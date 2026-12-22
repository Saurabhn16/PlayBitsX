import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Enforces the platform/game boundary:
 *  - core, infrastructure, shared and config never depend on (or mention) a game
 *  - infrastructure never depends on core; shared depends on neither
 *  - a game module never reaches into core or into another game
 *  - only the composition root (server.ts, games/index.ts) wires games in
 */
const SRC = path.resolve(__dirname, '../../src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.ts$/.test(name) ? [full] : [];
  });
}

interface SourceFile {
  rel: string;
  layer: string;
  game: string | null;
  text: string;
  imports: { spec: string; target: string | null }[];
}

const files: SourceFile[] = walk(SRC).map((full) => {
  const rel = path.relative(SRC, full).split(path.sep).join('/');
  const text = readFileSync(full, 'utf8');
  const specs = [...text.matchAll(/(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]!);
  return {
    rel,
    layer: rel.includes('/') ? rel.split('/')[0]! : '(root)',
    game: rel.startsWith('games/') && rel.split('/').length > 2 ? rel.split('/')[1]! : null,
    text,
    imports: specs.map((spec) => ({
      spec,
      target: spec.startsWith('.')
        ? path.relative(SRC, path.resolve(path.dirname(full), spec)).split(path.sep).join('/')
        : null,
    })),
  };
});

const violations = (predicate: (f: SourceFile, spec: string, target: string | null) => boolean) =>
  files.flatMap((f) => f.imports.filter((i) => predicate(f, i.spec, i.target)).map((i) => `${f.rel} -> ${i.spec}`));

const PLATFORM_LAYERS = new Set(['core', 'infrastructure', 'shared', 'config']);
const COMPOSITION_ROOTS = new Set(['server.ts', 'games/index.ts']);

describe('architecture boundaries (api)', () => {
  it('scans the source tree', () => {
    expect(files.length).toBeGreaterThan(40);
    expect(files.some((f) => f.game === 'bingo')).toBe(true);
  });

  it('platform layers never import game modules or game contracts', () => {
    expect(
      violations(
        (f, spec, target) =>
          PLATFORM_LAYERS.has(f.layer) &&
          ((target?.startsWith('games') ?? false) || spec.startsWith('@bitlobby/contracts/games')),
      ),
    ).toEqual([]);
  });

  it('platform layers contain no game-specific code', () => {
    const offenders = files.filter((f) => PLATFORM_LAYERS.has(f.layer) && /bingo/i.test(f.text)).map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it('only the composition root wires games into the platform', () => {
    expect(
      violations((f, _spec, target) => !f.rel.startsWith('games/') && !COMPOSITION_ROOTS.has(f.rel) && (target?.startsWith('games') ?? false)),
    ).toEqual([]);
  });

  it('calls know nothing about games or sessions, and sessions nothing about calls', () => {
    const uses = (from: string, to: RegExp) =>
      files.filter((f) => f.rel.startsWith(from)).flatMap((f) => f.imports.filter((i) => to.test(i.target ?? '')).map((i) => `${f.rel} → ${i.spec}`));
    expect(uses('core/calls/', /^(games|core\/(game-|rooms|matchmaking))/)).toEqual([]);
    expect(uses('core/game-sessions/', /^core\/calls/)).toEqual([]);
  });

  it('infrastructure does not depend on core; shared depends on neither', () => {
    expect(violations((f, _s, t) => f.layer === 'infrastructure' && (t?.startsWith('core') ?? false))).toEqual([]);
    expect(
      violations((f, _s, t) => f.layer === 'shared' && ((t?.startsWith('core') || t?.startsWith('infrastructure')) ?? false)),
    ).toEqual([]);
  });

  it('game modules depend only on the SDK, contracts, infrastructure and shared — never core or other games', () => {
    expect(
      violations((f, spec, target) => {
        if (!f.game) return false;
        if (target?.startsWith('core')) return true;
        if (target?.startsWith('games/') && !target.startsWith(`games/${f.game}`)) return true;
        const contractGame = spec.match(/^@bitlobby\/contracts\/games\/([^/]+)/)?.[1];
        return contractGame !== undefined && contractGame !== f.game;
      }),
    ).toEqual([]);
  });
});
