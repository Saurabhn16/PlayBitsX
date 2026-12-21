import type { ClientGameModule } from '../shared/game-module';
import { bingoClientModule } from './bingo';
import { chessClientModule } from './chess';
import { drawClientModule } from './draw';
import { ludoClientModule } from './ludo';
import { squaresClientModule } from './squares';

/** Installed client game modules. Adding a game = one import and one entry here. */
export const clientGameModules: readonly ClientGameModule[] = [
  bingoClientModule,
  ludoClientModule,
  squaresClientModule,
  drawClientModule,
  chessClientModule,
];
