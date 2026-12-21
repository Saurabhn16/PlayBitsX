import { lazy } from 'react';
import { BINGO_GAME_ID } from '@bitlobby/contracts/games/bingo';
import type { ClientGameModule } from '../../shared/game-module';
import { BingoConfigFields } from './components/BingoConfigFields';
import { BingoEmblem } from './components/BingoEmblem';
import { BingoHistoryView } from './components/BingoHistoryView';

export const bingoClientModule: ClientGameModule = {
  id: BINGO_GAME_ID,
  displayName: 'Bingo',
  tagline: 'Arrange your 5×5 board, take turns calling numbers, and race to spell B-I-N-G-O.',
  accent: '#f59e0b',
  rules: [
    'Everyone gets the numbers 1–25 on a 5×5 board; shuffle until you like it.',
    'Players take turns calling a number — it is marked on every board.',
    'Each full row, column or diagonal earns a letter. First to B-I-N-G-O wins.',
    'Run out of time and a random number is called for you.',
  ],
  scoreLabel: 'Most lines',
  Emblem: BingoEmblem,
  // Loaded when a game is opened, not with the app.
  SessionView: lazy(() => import('./pages/BingoSessionView').then((m) => ({ default: m.BingoSessionView }))),
  ConfigFields: BingoConfigFields,
  HistoryView: BingoHistoryView,
};
