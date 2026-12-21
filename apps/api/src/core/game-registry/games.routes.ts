import { Router } from 'express';
import { gameRegistry, requireGame, toCatalogEntry } from './game-registry';

/** Public game catalog: what the platform can host. */
export function gameRoutes(): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json(gameRegistry.list().map(toCatalogEntry));
  });

  router.get('/:gameId', (req, res) => {
    res.json(toCatalogEntry(requireGame(req.params.gameId!)));
  });

  return router;
}
