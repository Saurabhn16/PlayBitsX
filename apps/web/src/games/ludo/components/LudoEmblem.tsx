/** Catalog artwork: four coloured corners around a cross. */
export function LudoEmblem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <rect x={2} y={2} width={11} height={11} rx={2} fill="#ef4444" />
      <rect x={17} y={2} width={11} height={11} rx={2} fill="#22c55e" />
      <rect x={17} y={17} width={11} height={11} rx={2} fill="#eab308" />
      <rect x={2} y={17} width={11} height={11} rx={2} fill="#3b82f6" />
      <circle cx={7.5} cy={7.5} r={2.6} fill="#fff" />
      <circle cx={22.5} cy={22.5} r={2.6} fill="#fff" />
    </svg>
  );
}
