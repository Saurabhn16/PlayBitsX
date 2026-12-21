import type { ClientGameModule } from '../shared/game-module';
import { bingoClientModule } from './bingo';
import { squaresClientModule } from './squares';

/** Installed client game modules. Adding a game = one import and one entry here. */
export const clientGameModules: readonly ClientGameModule[] = [bingoClientModule, squaresClientModule];
