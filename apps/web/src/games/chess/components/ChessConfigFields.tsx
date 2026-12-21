import { CHESS_DEFAULT_CONFIG, CHESS_TIME_CONTROL_IDS, ChessConfigSchema, type ChessConfig, type ChessTimeControl } from '@bitlobby/contracts/games/chess';
import type { GameConfigFieldsProps } from '../../../shared/game-module';

export const TIME_CONTROL_LABELS: Record<ChessTimeControl, string> = {
  '1+0': 'Bullet · 1 min',
  '3+2': 'Blitz · 3 min + 2 s',
  '5+0': 'Blitz · 5 min',
  '10+0': 'Rapid · 10 min',
  '15+10': 'Rapid · 15 min + 10 s',
  none: 'Casual · no clock (5 min a move)',
};

export function toChessConfig(value: Record<string, unknown>): ChessConfig {
  const parsed = ChessConfigSchema.safeParse(value);
  return parsed.success ? parsed.data : CHESS_DEFAULT_CONFIG;
}

const select = 'w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm disabled:opacity-60';

export function ChessConfigFields({ value, onChange, disabled }: GameConfigFieldsProps) {
  const config = toChessConfig(value);
  const set = (patch: Partial<ChessConfig>) => onChange({ ...config, ...patch });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Time control</span>
        <select disabled={disabled} className={select} value={config.timeControl} onChange={(e) => set({ timeControl: e.target.value as ChessTimeControl })}>
          {CHESS_TIME_CONTROL_IDS.map((id) => (
            <option key={id} value={id}>
              {TIME_CONTROL_LABELS[id]}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted">Colours (rematches swap)</span>
        <select disabled={disabled} className={select} value={config.colour} onChange={(e) => set({ colour: e.target.value as ChessConfig['colour'] })}>
          <option value="random">Random</option>
          <option value="white">Host plays white</option>
          <option value="black">Host plays black</option>
        </select>
      </label>
    </div>
  );
}
