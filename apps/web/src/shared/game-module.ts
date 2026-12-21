import type { ComponentType, ReactNode } from 'react';
import type { CurrentUser, HistoryDetailDto, SessionDto } from '@bitlobby/contracts';

/**
 * The client-side game contract (the web counterpart of @bitlobby/game-sdk).
 * Game modules implement it; the platform renders it without knowing the game.
 * Game modules import only this file, shared/, infrastructure/ and contracts.
 */
/** Layout every session view renders through; the platform supplies the implementation. */
export interface GameShellProps {
  gameId: string;
  /** What is happening now, in a few words ("Your turn — roll"). */
  title: ReactNode;
  subtitle?: ReactNode;
  /** Server deadline for the current turn or phase. */
  deadline?: number | null;
  /** Highlights the board and fires the your-turn alert. */
  myTurn?: boolean;
  headerActions?: ReactNode;
  /** Live scoreboard: card on wide screens, strip on phones. */
  scoreboard: { card: ReactNode; strip: ReactNode };
  /** Result banner and record card, shown above the board when the game ends. */
  banner?: ReactNode;
  /** The board. */
  children: ReactNode;
  /** Under the board, e.g. revealed boards after the game. */
  after?: ReactNode;
  /** Game feed (moves, calls, guesses) and its tab name on phones. */
  feed?: { label: string; content: ReactNode };
  chat: ReactNode;
}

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
  /** Platform session layout: header, timer, live scoreboard, feed, chat and turn alerts. */
  Shell: ComponentType<GameShellProps>;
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
  /** Small square artwork for the game catalog, drawn in `currentColor` (the accent). */
  Emblem?: ComponentType<{ size: number }>;
  /** Label for a player's best single-match score on platform pages, e.g. "Most lines". */
  /** Label of the best-score stat; null when the game has no meaningful score (chess). */
  scoreLabel?: string | null;
  /** The whole in-game experience for a running or finished session. */
  SessionView: ComponentType<GameSessionViewProps>;
  /** Room-lobby settings editor for the game's configuration. */
  ConfigFields?: ComponentType<GameConfigFieldsProps>;
  /** Extra detail on the match-history page. */
  HistoryView?: ComponentType<GameHistoryViewProps>;
}
