import { LUDO_DEFAULT_CONFIG, LudoConfigSchema, type LudoConfig } from '@bitlobby/contracts/games/ludo';
import type { GameConfigFieldsProps } from '../../../shared/game-module';

export function toLudoConfig(value: Record<string, unknown>): LudoConfig {
  const parsed = LudoConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : LUDO_DEFAULT_CONFIG;
}

const OPTIONS: Array<[keyof LudoConfig, string, string]> = [
  ['quickGame', 'Quick game', 'Ends when the first player gets all four tokens home'],
  ['threeSixes', 'Three 6s end the turn', 'A third 6 in a row moves nothing'],
  ['captureBonus', 'Capture bonus', 'Sending a token home earns another roll'],
  ['overshootBounces', 'Overshoot bounces', 'A roll past home bounces back instead of being wasted'],
];

export function LudoConfigFields({ value, onChange, disabled }: GameConfigFieldsProps) {
  const config = toLudoConfig(value);
  const set = (patch: Partial<LudoConfig>) => onChange({ ...config, ...patch });
  return (
    <div className="space-y-4">
      <label className="block space-y-1.5 sm:max-w-xs">
        <span className="text-xs font-medium text-muted">Time per roll or move</span>
        <select
          disabled={disabled}
          className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60"
          value={config.turnTimeLimitSeconds}
          onChange={(e) => set({ turnTimeLimitSeconds: Number(e.target.value) })}
        >
          {[10, 15, 20, 30, 45, 60].map((s) => (
            <option key={s} value={s}>
              {s} seconds
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        {OPTIONS.map(([key, label, hint]) => (
          <label key={key} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2/60 p-3 text-sm">
            <input type="checkbox" className="mt-0.5" disabled={disabled} checked={Boolean(config[key])} onChange={(e) => set({ [key]: e.target.checked })} />
            <span>
              <span className="font-medium">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
