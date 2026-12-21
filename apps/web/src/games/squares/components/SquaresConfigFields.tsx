import {
  SQUARES_DEFAULT_CONFIG,
  SQUARES_MAX_GRID,
  SQUARES_MIN_GRID,
  SquaresConfigSchema,
  type SquaresConfig,
} from '@bitlobby/contracts/games/squares';
import type { GameConfigFieldsProps } from '../../../shared/game-module';

export function toSquaresConfig(value: Record<string, unknown>): SquaresConfig {
  const parsed = SquaresConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : SQUARES_DEFAULT_CONFIG;
}

const select = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60';

export function SquaresConfigFields({ value, onChange, disabled }: GameConfigFieldsProps) {
  const config = toSquaresConfig(value);
  const set = (patch: Partial<SquaresConfig>) => onChange({ ...config, ...patch });
  const sizes = Array.from({ length: SQUARES_MAX_GRID - SQUARES_MIN_GRID + 1 }, (_, i) => SQUARES_MIN_GRID + i);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Board size</span>
        <select
          disabled={disabled}
          className={select}
          value={config.gridSize ?? 'auto'}
          onChange={(e) => set({ gridSize: e.target.value === 'auto' ? null : Number(e.target.value) })}
        >
          <option value="auto">Auto (4×4 for 2 players, 5×5 for 3–4)</option>
          {sizes.map((n) => (
            <option key={n} value={n}>
              {n}×{n} boxes
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Turn timer</span>
        <select
          disabled={disabled}
          className={select}
          value={config.turnTimeLimitSeconds}
          onChange={(e) => set({ turnTimeLimitSeconds: Number(e.target.value) })}
        >
          {[10, 15, 20, 30, 45, 60, 90, 120].map((s) => (
            <option key={s} value={s}>
              {s} seconds
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
