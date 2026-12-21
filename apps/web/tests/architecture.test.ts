import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '../src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

const rel = (file: string) => path.relative(SRC, file).replaceAll('\\', '/');
const layerOf = (file: string) => rel(file).split('/')[0]!;

/** Resolved in-repo layer of every relative import, plus raw package imports. */
function importsOf(file: string): { layer: string | null; target: string; spec: string }[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)].map(([, spec]) => {
    if (!spec!.startsWith('.')) return { layer: null, target: spec!, spec: spec! };
    const target = rel(path.resolve(path.dirname(file), spec!));
    return { layer: target.split('/')[0]!, target, spec: spec! };
  });
}

const all = files(SRC);
const inLayer = (layer: string) => all.filter((f) => layerOf(f) === layer);

function violations(layer: string, test: (imp: ReturnType<typeof importsOf>[number], file: string) => boolean) {
  return inLayer(layer).flatMap((file) => importsOf(file).filter((imp) => test(imp, file)).map((imp) => `${rel(file)} → ${imp.spec}`));
}

describe('web architecture boundaries', () => {
  it('platform layers never import game modules or game contracts', () => {
    for (const layer of ['core', 'infrastructure', 'shared', 'features']) {
      expect(violations(layer, (imp) => imp.layer === 'games' || imp.target.startsWith('@bitlobby/contracts/games/'))).toEqual([]);
    }
  });

  it('platform layers contain no Bingo-specific code', () => {
    const offenders = ['core', 'infrastructure', 'shared', 'features']
      .flatMap(inLayer)
      .filter((f) => /bingo/i.test(readFileSync(f, 'utf8')))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('game modules use only shared, infrastructure and their own code', () => {
    expect(violations('games', (imp) => imp.layer === 'core' || imp.layer === 'features' || imp.layer === 'app')).toEqual([]);
    const crossGame = inLayer('games').flatMap((file) => {
      const game = rel(file).split('/')[1];
      return importsOf(file)
        .filter((imp) => imp.layer === 'games' && !rel(file).endsWith('registry.ts'))
        .filter((imp) => imp.target.split('/')[1] !== game)
        .map((imp) => `${rel(file)} → ${imp.spec}`);
    });
    expect(crossGame).toEqual([]);
  });

  it('infrastructure and shared stay below core', () => {
    expect(violations('infrastructure', (imp) => ['core', 'features', 'app'].includes(imp.layer ?? ''))).toEqual([]);
    expect(violations('shared', (imp) => ['core', 'features', 'app', 'infrastructure'].includes(imp.layer ?? ''))).toEqual([]);
  });

  it('only the app shell wires installed games in', () => {
    const wiring = all.filter((f) => !['games', 'app'].includes(layerOf(f))).filter((f) => importsOf(f).some((i) => i.target === 'games/registry'));
    expect(wiring.map(rel)).toEqual([]);
  });
});
