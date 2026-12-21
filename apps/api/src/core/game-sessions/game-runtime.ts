import { ErrorCodes } from '@bitlobby/contracts';
import type { AnyGameDefinition, GameActionBase, GameActor, GameRegistry, GameResults } from '@bitlobby/game-sdk';
import { withTransaction, type DbTransaction } from '../../infrastructure/database/prisma';
import { Errors } from '../../shared/errors/app-error';
import { KeyedMutex } from '../../shared/utilities/keyed-mutex';
import { recordCompletion } from './game-completion';
import { createGameContext } from './game-context';

export type RuntimeCommand =
  | {
      kind: 'action';
      sessionId: string;
      /** Idempotency key, unique per session. */
      requestId: string;
      expectedVersion?: number;
      /** Rejects the command if the session belongs to another game. */
      expectedGameId?: string;
      actor: GameActor;
      action: GameActionBase;
    }
  | { kind: 'leave'; sessionId: string; requestId: string; userId: string };

export interface LockedSession {
  id: string;
  roomId: string;
  gameId: string;
  gameVersion: string;
  status: string;
  stateVersion: number;
  startedAt: Date;
}

export interface RuntimeOutcome {
  command: RuntimeCommand;
  /** True when the requestId was already applied; nothing changed. */
  duplicate: boolean;
  session: LockedSession;
  definition: AnyGameDefinition;
  version: number;
  state: unknown;
  events: readonly unknown[];
  results: GameResults | null;
  participantIds: string[];
}

/**
 * Applies one command to one session, atomically:
 *   lock session row → idempotency → authorization → version check →
 *   restore state → validate → process → game repository save →
 *   action log → (results/history/stats) → bump version.
 *
 * Game-agnostic: everything game-specific goes through the definition.
 * Per-session ordering: an in-process mutex plus `SELECT … FOR UPDATE`
 * (the latter keeps it correct across API instances).
 */
export class GameRuntime {
  private readonly mutex = new KeyedMutex();

  constructor(private readonly registry: GameRegistry) {}

  execute(command: RuntimeCommand): Promise<RuntimeOutcome> {
    return this.mutex.runExclusive(command.sessionId, () => withTransaction((tx) => this.apply(tx, command)));
  }

  private async apply(tx: DbTransaction, command: RuntimeCommand): Promise<RuntimeOutcome> {
    const rows = await tx.$queryRaw<LockedSession[]>`
      SELECT "id", "roomId", "gameId", "gameVersion", "status"::text AS "status", "stateVersion", "startedAt"
      FROM "GameSession" WHERE "id" = ${command.sessionId} FOR UPDATE`;
    const session = rows[0];
    if (!session) throw Errors.notFound('Game session');
    if (command.kind === 'action' && command.expectedGameId && command.expectedGameId !== session.gameId) {
      throw Errors.conflict(ErrorCodes.GAME_MISMATCH, `Session ${session.id} is not a ${command.expectedGameId} game`);
    }

    const definition = this.registry.get(session.gameId);
    const { engine, persistence } = definition;
    const players = await tx.gamePlayer.findMany({
      where: { sessionId: session.id },
      select: { userId: true, status: true },
    });
    const participantIds = players.map((p) => p.userId);
    const actorId =
      command.kind === 'leave' ? command.userId : command.actor.kind === 'player' ? command.actor.playerId : null;

    const prior = await tx.gameAction.findUnique({
      where: { sessionId_requestId: { sessionId: session.id, requestId: command.requestId } },
    });
    if (prior) {
      if (prior.actorId !== actorId) throw Errors.conflict(ErrorCodes.CONFLICT, 'requestId already used');
      const state = engine.restoreState(await persistence.load(tx, session.id));
      return {
        command,
        duplicate: true,
        session,
        definition,
        version: session.stateVersion,
        state,
        events: [],
        results: null,
        participantIds,
      };
    }

    if (session.status !== 'ACTIVE') throw Errors.conflict(ErrorCodes.SESSION_NOT_ACTIVE, 'This game has ended');
    if (actorId) {
      const player = players.find((p) => p.userId === actorId);
      if (!player) throw Errors.forbidden('You are not playing in this game', ErrorCodes.NOT_A_PARTICIPANT);
      if (player.status !== 'ACTIVE') throw Errors.forbidden('You have left this game', ErrorCodes.PLAYER_NOT_ACTIVE);
    }
    if (
      command.kind === 'action' &&
      command.expectedVersion !== undefined &&
      command.expectedVersion !== session.stateVersion
    ) {
      throw Errors.conflict(ErrorCodes.STALE_STATE, 'Game state changed; resynchronising', {
        currentVersion: session.stateVersion,
      });
    }

    const state = engine.restoreState(await persistence.load(tx, session.id));
    const ctx = createGameContext();
    const at = new Date(ctx.now);

    let transition: { state: unknown; events: readonly unknown[] };
    let actionType: string;
    let payload: unknown;
    if (command.kind === 'leave') {
      transition = engine.removePlayer(state, command.userId, ctx);
      await tx.gamePlayer.update({
        where: { sessionId_userId: { sessionId: session.id, userId: command.userId } },
        data: { status: 'LEFT', leftAt: at },
      });
      actionType = 'platform:player_left';
      payload = { userId: command.userId };
    } else {
      const validation = engine.validateAction(state, command.action, command.actor, ctx);
      if (!validation.ok) throw Errors.unprocessable(validation.code, validation.message);
      transition = engine.processAction(state, command.action, command.actor, ctx);
      actionType = command.action.type;
      payload = command.action;
    }

    await persistence.save(tx, session.id, { previous: state, next: transition.state, at });

    const version = session.stateVersion + 1;
    await tx.gameAction.create({
      data: {
        sessionId: session.id,
        actorId,
        type: actionType,
        payload: JSON.parse(JSON.stringify(payload)),
        requestId: command.requestId,
        resultVersion: version,
      },
    });

    let results: GameResults | null = null;
    if (engine.isComplete(transition.state)) {
      results = engine.calculateResults(transition.state);
      await recordCompletion(tx, session, participantIds, results, at);
    }

    await tx.gameSession.update({
      where: { id: session.id },
      data: { stateVersion: version, ...(results ? { status: 'COMPLETED', endedAt: at } : {}) },
    });

    return {
      command,
      duplicate: false,
      session,
      definition,
      version,
      state: transition.state,
      events: transition.events,
      results,
      participantIds,
    };
  }
}
