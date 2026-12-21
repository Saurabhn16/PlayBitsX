/**
 * The contract every game engine implements. The platform drives a session
 * exclusively through this interface and never inspects game state itself.
 *
 * Engines must be pure and deterministic: all time and randomness come from
 * the supplied {@link GameContext}, and state is never mutated in place.
 */

/** Time and randomness supplied by the platform (seedable in tests). */
export interface GameContext {
  /** Current time, epoch milliseconds. */
  readonly now: number;
  /** Uniform random number in [0, 1). */
  random(): number;
}

/** A seated participant, as the platform hands it to the engine. */
export interface GamePlayerRef {
  readonly id: string;
  readonly seat: number;
  readonly displayName: string;
}

/** Who is acting: a seated player, or the platform itself (deadlines). */
export type GameActor =
  | { readonly kind: 'player'; readonly playerId: string }
  | { readonly kind: 'system' };

export interface GameInitInput<TConfig> {
  readonly sessionId: string;
  /** Room host at the moment the session started. */
  readonly hostId: string;
  /** Players ordered by seat. */
  readonly players: readonly GamePlayerRef[];
  readonly config: TConfig;
  /** 1 for the room's first session, 2 for its first rematch, and so on (e.g. to rotate who starts). */
  readonly matchNumber: number;
}

export type ActionValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: string; readonly message: string };

/** Result of applying an action: the next state plus domain events. */
export interface GameTransition<TState, TEvent> {
  readonly state: TState;
  readonly events: readonly TEvent[];
}

/** A system action the platform must dispatch once `at` is reached. */
export interface GameDeadline<TAction> {
  readonly at: number;
  readonly action: TAction;
}

export type GameOutcome = 'WIN' | 'LOSS' | 'DRAW' | 'FORFEIT';

export interface PlayerStanding {
  readonly playerId: string;
  /** 1 = best. Ties share a placement. */
  readonly placement: number;
  readonly outcome: GameOutcome;
  readonly score: number;
  readonly stats?: Readonly<Record<string, number | string | boolean>>;
}

export interface GameResults {
  readonly endReason: string;
  readonly standings: readonly PlayerStanding[];
  /** Game-specific summary stored with the match history. JSON-serialisable. */
  readonly summary: Readonly<Record<string, unknown>>;
}

/** Every action is a tagged object so the platform can log its type. */
export interface GameActionBase {
  readonly type: string;
}

export interface GameEngine<
  TConfig,
  TState,
  TAction extends GameActionBase,
  TEvent,
  TPublicState,
  TPrivateState,
  TPlayerState,
> {
  /** Initialize game: build the opening state for the seated players. */
  initialize(input: GameInitInput<TConfig>, ctx: GameContext): TState;

  /** Generate player state: the per-player starting state (e.g. a dealt board). */
  createPlayerState(player: GamePlayerRef, config: TConfig, ctx: GameContext): TPlayerState;

  /** Validate player action. Must not throw for rule violations. */
  validateAction(state: TState, action: TAction, actor: GameActor, ctx: GameContext): ActionValidation;

  /** Process action. Only called after validateAction returned ok. */
  processAction(
    state: TState,
    action: TAction,
    actor: GameActor,
    ctx: GameContext,
  ): GameTransition<TState, TEvent>;

  /** A player left or was removed by the platform (forfeit). */
  removePlayer(state: TState, playerId: string, ctx: GameContext): GameTransition<TState, TEvent>;

  /** Get public game state: what every participant may see. */
  getPublicState(state: TState): TPublicState;

  /** Get private player state: what only `playerId` may see; null if not a player. */
  getPrivateState(state: TState, playerId: string): TPrivateState | null;

  /** Check game completion. */
  isComplete(state: TState): boolean;

  /** Calculate results. Only called once isComplete returns true. */
  calculateResults(state: TState): GameResults;

  /**
   * Restore game state from what the game's repository loaded. Validates the
   * snapshot and migrates older schema versions to the current one.
   */
  restoreState(snapshot: unknown): TState;

  /** Next timed system action (turn timer, setup timer), if any. */
  getNextDeadline?(state: TState): GameDeadline<TAction> | null;
}
