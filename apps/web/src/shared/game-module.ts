import type { ComponentType, ReactNode } from 'react';
import type { CurrentUser, HistoryDetailDto, SessionDto } from '@bitlobby/contracts';

/**
 * The client-side game contract (the web counterpart of @bitlobby/game-sdk).
 * Game modules implement it; the platform renders it without knowing the game.
 * Game modules import only this file, shared/, infrastructure/ and contracts.
 */
export interface GameSessionViewProps {
  session: SessionDto;
  me: CurrentUser;
  /** Platform chat for the session's room, placed wherever the game wants it. */
  chat: ReactNode;
  /** Forfeits and leaves the session (platform handles navigation). */
  leave(): Promise<void>;
  /** Goes back to the room lobby. */
  backToRoom(): void;
  /** Platform rematch vote for a finished session; null while playing or when unavailable. */
  rematch: ReactNode;
  /** Platform card with the player's updated record for this game; null while playing. */
  playerStats: ReactNode;
}

export interface GameConfigFieldsProps {
  value: Record<string, unknown>;
  onChange(next: Record<string, unknown>): void;
  disabled: boolean;
}

export interface GameHistoryViewProps {
  detail: HistoryDetailDto;
}

export interface ClientGameModule {
  /** Must match the server game id. */
  id: string;
  displayName: string;
  tagline: string;
  /** CSS colour used for accents on platform pages. */
  accent: string;
  rules: string[];
  /** Label for a player's best single-match score on platform pages, e.g. "Most lines". */
  scoreLabel?: string;
  /** The whole in-game experience for a running or finished session. */
  SessionView: ComponentType<GameSessionViewProps>;
  /** Room-lobby settings editor for the game's configuration. */
  ConfigFields?: ComponentType<GameConfigFieldsProps>;
  /** Extra detail on the match-history page. */
  HistoryView?: ComponentType<GameHistoryViewProps>;
}
