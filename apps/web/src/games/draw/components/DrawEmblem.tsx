/** Catalog artwork: a pencil over a squiggle. */
export function DrawEmblem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <rect x={2} y={2} width={26} height={26} rx={5} fill="#f8fafc" />
      <path d="M6 22 C9 15 12 25 15 18 S21 14 24 20" fill="none" stroke="#ec4899" strokeWidth={2.4} strokeLinecap="round" />
      <path d="M18 5 L25 12 L13 24 L8 25 L9 20 Z" fill="#f59e0b" stroke="#0b1020" strokeWidth={1.2} strokeLinejoin="round" />
      <path d="M18 5 L25 12 L23 14 L16 7 Z" fill="#f472b6" stroke="#0b1020" strokeWidth={1.2} strokeLinejoin="round" />
    </svg>
  );
}
