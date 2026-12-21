/** Catalog artwork: a 2×2 corner of dots with one claimed box. */
export function SquaresEmblem({ size }: { size: number }) {
  const dots = [4, 15, 26];
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <rect x={4} y={4} width={11} height={11} rx={1.5} fill="currentColor" opacity={0.35} />
      <path d="M4 4H15V15H4Z" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M15 4H26M15 15V26" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" opacity={0.55} />
      {dots.flatMap((y) => dots.map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={2.2} fill="#fff" />))}
    </svg>
  );
}
