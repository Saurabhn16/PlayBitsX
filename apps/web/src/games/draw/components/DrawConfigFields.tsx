import { DRAW_DEFAULT_CONFIG, DrawConfigSchema, type DrawConfig } from '@bitlobby/contracts/games/draw';
import type { GameConfigFieldsProps } from '../../../shared/game-module';

export function toDrawConfig(value: Record<string, unknown>): DrawConfig {
  const parsed = DrawConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : DRAW_DEFAULT_CONFIG;
}

const select = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60';

export function DrawConfigFields({ value, onChange, disabled }: GameConfigFieldsProps) {
  const config = toDrawConfig(value);
  const set = (patch: Partial<DrawConfig>) => onChange({ ...config, ...patch });
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Rounds (everyone draws once a round)</span>
        <select disabled={disabled} className={select} value={config.rounds} onChange={(e) => set({ rounds: Number(e.target.value) })}>
          {[2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n} rounds
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Drawing time</span>
        <select disabled={disabled} className={select} value={config.drawSeconds} onChange={(e) => set({ drawSeconds: Number(e.target.value) as DrawConfig['drawSeconds'] })}>
          {[60, 80, 100, 120].map((n) => (
            <option key={n} value={n}>
              {n} seconds
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 self-end rounded-lg border border-line bg-surface-2/60 p-2.5 text-sm">
        <input type="checkbox" disabled={disabled} checked={config.hints} onChange={(e) => set({ hints: e.target.checked })} />
        Reveal letters as hints
      </label>
    </div>
  );
}
