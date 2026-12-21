import { lazy } from 'react';
import { LUDO_GAME_ID } from '@bitlobby/contracts/games/ludo';
import type { ClientGameModule } from '../../shared/game-module';
import { LudoConfigFields } from './components/LudoConfigFields';
import { LudoEmblem } from './components/LudoEmblem';
import { LudoHistoryView } from './components/LudoHistoryView';

export const ludoClientModule: ClientGameModule = {
  id: LUDO_GAME_ID,
  displayName: 'Ludo',
  tagline: 'Roll, race your four tokens home, and send rivals back to base.',
  accent: '#f43f5e',
  rules: [
    'Roll the die, then move one of your tokens that many squares.',
    'A 6 brings a token out of base and gives you another roll.',
    'Land on a rival to send them back to base (not on star or start squares).',
    'Get all four tokens home with an exact roll to finish.',
  ],
  scoreLabel: 'Most captures',
  Emblem: LudoEmblem,
  SessionView: lazy(() => import('./pages/LudoSessionView').then((m) => ({ default: m.LudoSessionView }))),
  ConfigFields: LudoConfigFields,
  HistoryView: LudoHistoryView,
};
