import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ClientGameModule } from '../../shared/game-module';

export type { ClientGameModule } from '../../shared/game-module';

const GameModulesContext = createContext<ReadonlyMap<string, ClientGameModule>>(new Map());

/** Installed client game modules, injected once at the app root. */
export function GameModulesProvider({ modules, children }: { modules: readonly ClientGameModule[]; children: ReactNode }) {
  const value = useMemo(() => new Map(modules.map((m) => [m.id, m])), [modules]);
  return <GameModulesContext.Provider value={value}>{children}</GameModulesContext.Provider>;
}

export function useGameModules(): ReadonlyMap<string, ClientGameModule> {
  return useContext(GameModulesContext);
}

export function useGameModule(gameId: string | undefined): ClientGameModule | undefined {
  const modules = useGameModules();
  return gameId ? modules.get(gameId) : undefined;
}
