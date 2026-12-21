import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '../core/auth/auth.store';
import { GameModulesProvider } from '../core/game-sessions/game-modules';
import { clientGameModules } from '../games/registry';
import { Toaster } from '../shared/components/toast';

export function AppProviders({ children }: { children: ReactNode }) {
  const bootstrap = useAuthStore((s) => s.bootstrap);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <GameModulesProvider modules={clientGameModules}>
      {children}
      <Toaster />
    </GameModulesProvider>
  );
}
