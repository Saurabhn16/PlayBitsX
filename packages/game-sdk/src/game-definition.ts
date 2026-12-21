import type { GameActionBase, GameEngine } from './game-engine';

/** Anything with a zod-like `parse`. Keeps the SDK free of runtime dependencies. */
export interface Parser<T> {
  parse(input: unknown): T;
}

export interface GameConfiguration<TConfig> {
  /** Validates (and fills defaults for) a raw config object. */
  readonly schema: Parser<TConfig>;
  readonly defaults: TConfig;
}

export interface GameFeatures {
  readonly matchmaking: boolean;
  readonly invitations: boolean;
  readonly chat: boolean;
  readonly turnTimer: boolean;
  readonly rematch: boolean;
  readonly spectators: boolean;
}

/** Where the platform should deliver an outbound game event. */
export type GameEmissionTarget = 'session' | { readonly playerId: string };

export interface GameEmission {
  /** Full socket event name; must be namespaced with the game id (e.g. `bingo:number:called`). */
  readonly event: string;
  readonly to: GameEmissionTarget;
  readonly payload: unknown;
}

export interface InboundEventBinding<TAction> {
  /** Validates the client payload and turns it into an engine action. Throws on invalid input. */
  parse(payload: unknown): TAction;
}

/** Socket.IO surface owned by the game. The platform routes it; the game defines it. */
export interface GameEventBindings<TAction, TEvent, TState> {
  /** Event used to sync `{ public, private }` state to each participant. */
  readonly stateEvent: string;
  /** Client → server events, keyed by full event name. */
  readonly inbound: Readonly<Record<string, InboundEventBinding<TAction>>>;
  /** Maps an engine domain event to zero or more server → client emissions. */
  outbound(event: TEvent, state: TState): readonly GameEmission[];
}

export interface StateChange<TState> {
  /** null when the session is being created. */
  readonly previous: TState | null;
  readonly next: TState;
  readonly at: Date;
}

/**
 * Game-owned persistence. Each game stores its state in its own tables; the
 * platform only passes the open transaction through.
 */
export interface GameStateRepository<TState, TTx> {
  /** Returns a snapshot for `engine.restoreState`. */
  load(tx: TTx, sessionId: string): Promise<unknown>;
  save(tx: TTx, sessionId: string, change: StateChange<TState>): Promise<void>;
}

export interface GameDefinition<
  TConfig = unknown,
  TState = unknown,
  TAction extends GameActionBase = GameActionBase,
  TEvent = unknown,
  TPublicState = unknown,
  TPrivateState = unknown,
  TPlayerState = unknown,
  TTx = unknown,
> {
  /** Stable identifier; also the socket event namespace. Lowercase, e.g. `bingo`. */
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  /** Engine version recorded on every session it creates. */
  readonly version: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  readonly engine: GameEngine<TConfig, TState, TAction, TEvent, TPublicState, TPrivateState, TPlayerState>;
  readonly configuration: GameConfiguration<TConfig>;
  readonly supportedFeatures: GameFeatures;
  readonly events: GameEventBindings<TAction, TEvent, TState>;
  readonly persistence: GameStateRepository<TState, TTx>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameDefinition = GameDefinition<any, any, any, any, any, any, any, any>;

/** Identity helper that keeps the generic parameters inferred. */
export function defineGame<
  TConfig,
  TState,
  TAction extends GameActionBase,
  TEvent,
  TPublicState,
  TPrivateState,
  TPlayerState,
  TTx,
>(
  definition: GameDefinition<TConfig, TState, TAction, TEvent, TPublicState, TPrivateState, TPlayerState, TTx>,
): GameDefinition<TConfig, TState, TAction, TEvent, TPublicState, TPrivateState, TPlayerState, TTx> {
  return definition;
}
