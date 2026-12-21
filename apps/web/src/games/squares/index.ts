import { lazy } from 'react';
import { SQUARES_GAME_ID } from '@bitlobby/contracts/games/squares';
import type { ClientGameModule } from '../../shared/game-module';
import { SquaresConfigFields } from './components/SquaresConfigFields';
import { SquaresEmblem } from './components/SquaresEmblem';
import { SquaresHistoryView } from './components/SquaresHistoryView';

export const squaresClientModule: ClientGameModule = {
  id: SQUARES_GAME_ID,
  displayName: 'Connect Square',
  tagline: 'Join the dots, close a box to claim it — and go again.',
  accent: '#06b6d4',
  rules: [
    'Take turns drawing one line between two neighbouring dots.',
    'Close the fourth side of a box to claim it — then draw again.',
    'One line can close two boxes at once.',
    'When every line is drawn, the most boxes wins.',
  ],
  scoreLabel: 'Most boxes',
  Emblem: SquaresEmblem,
  // Loaded when a game is opened, not with the app.
  SessionView: lazy(() => import('./pages/SquaresSessionView').then((m) => ({ default: m.SquaresSessionView }))),
  ConfigFields: SquaresConfigFields,
  HistoryView: SquaresHistoryView,
};
