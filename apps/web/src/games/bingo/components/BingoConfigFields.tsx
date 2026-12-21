import { BINGO_DEFAULT_CONFIG, BINGO_LINES, BingoConfigSchema, type BingoConfig } from '@bitlobby/contracts/games/bingo';
import type { GameConfigFieldsProps } from '../../../shared/game-module';

export function toBingoConfig(value: Record<string, unknown>): BingoConfig {
  const parsed = BingoConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : BINGO_DEFAULT_CONFIG;
}

const select = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60';

export function BingoConfigFields({ value, onChange, disabled }: GameConfigFieldsProps) {
  const config = toBingoConfig(value);
  const set = (patch: Partial<BingoConfig>) => onChange({ ...config, ...patch });

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Lines to win</span>
        <select disabled={disabled} className={select} value={config.winningLines} onChange={(e) => set({ winningLines: Number(e.target.value) })}>
          {Array.from({ length: BINGO_LINES.length }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n} {n === 5 ? '(B-I-N-G-O)' : ''}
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
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Board setup time</span>
        <select
          disabled={disabled}
          className={select}
          value={config.setupTimeLimitSeconds}
          onChange={(e) => set({ setupTimeLimitSeconds: Number(e.target.value) })}
        >
          {[15, 30, 45, 60, 90, 120, 180].map((s) => (
            <option key={s} value={s}>
              {s} seconds
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
