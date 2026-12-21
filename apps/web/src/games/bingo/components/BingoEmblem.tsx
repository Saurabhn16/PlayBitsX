/** Catalog artwork: a 3×3 corner of a Bingo board with a completed diagonal. */
export function BingoEmblem({ size }: { size: number }) {
  const marked = new Set([0, 4, 8, 2]);
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={1 + (i % 3) * 10}
          y={1 + Math.floor(i / 3) * 10}
          width={8}
          height={8}
          rx={2}
          fill="currentColor"
          opacity={marked.has(i) ? 1 : 0.28}
        />
      ))}
      <line x1={5} y1={5} x2={25} y2={25} stroke="#fff" strokeWidth={1.6} strokeLinecap="round" opacity={0.85} />
    </svg>
  );
}
