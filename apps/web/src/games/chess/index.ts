import { lazy } from 'react';
import { CHESS_GAME_ID } from '@bitlobby/contracts/games/chess';
import type { ClientGameModule } from '../../shared/game-module';
import { ChessConfigFields } from './components/ChessConfigFields';
import { ChessEmblem } from './components/ChessEmblem';

export const chessClientModule: ClientGameModule = {
  id: CHESS_GAME_ID,
  displayName: 'Chess',
  tagline: 'Classic chess with clocks from bullet to casual.',
  accent: '#10b981',
  rules: [
    'Full chess rules: castling, en passant and promotion included.',
    'Checkmate wins. Stalemate, repetition, the 50-move rule and bare kings are draws.',
    'Run out of time and you lose, unless your opponent could never mate.',
    'Both sides must move within 30 seconds at the start, or the game is aborted.',
  ],
  scoreLabel: null,
  Emblem: ChessEmblem,
  SessionView: lazy(() => import('./pages/ChessSessionView').then((m) => ({ default: m.ChessSessionView }))),
  ConfigFields: ChessConfigFields,
  // Loaded on demand: chess.js stays out of the main bundle.
  HistoryView: lazy(() => import('./components/ChessHistoryView').then((m) => ({ default: m.ChessHistoryView }))),
};
