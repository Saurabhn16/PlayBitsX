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

/** How the platform's buffer for the current canvas applies a relay message. */
export type RelayBufferOp = 'append' | 'undo' | 'clear';

/** A relayed message as the platform buffers and replays it. */
export interface RelayMessage {
  readonly event: string;
  /** Sender's player id. */
  readonly from: string;
  readonly data: unknown;
  /** Messages with the same group form one unit for `undo` (e.g. one stroke). */
  readonly group: string | number | null;
}

export interface RelayBinding<TState> {
  /** Validates and normalises the payload; throws on bad input. */
  parse(data: unknown): unknown;
  /** Whether this player may send it in this state (e.g. only the drawer). */
  authorize(state: TState, playerId: string): boolean;
  readonly buffer: RelayBufferOp;
  /** Group id of an appended message, for `undo`. */
  group?(data: unknown): string | number | null;
}

/**
 * High-frequency messages (e.g. drawing strokes) that skip the action
 * pipeline: the platform authorizes, rate-limits and broadcasts them, and
 * buffers the current canvas for players who reconnect. Nothing is saved per
 * message; when the canvas closes the game gets it back as a system action.
 */
export interface GameRelay<TState, TAction> {
  readonly events: Readonly<Record<string, RelayBinding<TState>>>;
  /** Identifies the current canvas, or null when nothing may be relayed. A change closes the buffer. */
  bufferKey(state: TState): string | null;
  /** Turns a closed buffer into a system action that saves it, or null to drop it. */
  archive?(key: string, messages: readonly RelayMessage[]): TAction | null;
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
  /** Optional real-time relay (see GameRelay). */
  readonly relay?: GameRelay<TState, TAction>;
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
