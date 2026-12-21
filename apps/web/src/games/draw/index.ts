import { lazy } from 'react';
import { DRAW_GAME_ID } from '@bitlobby/contracts/games/draw';
import type { ClientGameModule } from '../../shared/game-module';
import { DrawConfigFields } from './components/DrawConfigFields';
import { DrawEmblem } from './components/DrawEmblem';
import { DrawHistoryView } from './components/DrawHistoryView';

export const drawClientModule: ClientGameModule = {
  id: DRAW_GAME_ID,
  displayName: 'Draw & Guess',
  tagline: 'Take turns drawing a secret word while everyone races to guess it.',
  accent: '#ec4899',
  rules: [
    'Each turn one player picks a word and draws it; everyone else guesses.',
    'Guess sooner for more points. The drawer scores for every correct guess.',
    'Close guesses are hinted only to you, and letters are revealed as time runs out.',
    'Room chat is off during the game: talk through your guesses instead.',
  ],
  scoreLabel: 'Best score',
  Emblem: DrawEmblem,
  SessionView: lazy(() => import('./pages/DrawSessionView').then((m) => ({ default: m.DrawSessionView }))),
  ConfigFields: DrawConfigFields,
  HistoryView: DrawHistoryView,
};
