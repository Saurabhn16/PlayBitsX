import type { SeatShapeName } from '../constants/seats';
import { seatStyle } from '../constants/seats';

/** SVG path for a seat shape centred on (cx, cy) with radius r. */
export function seatShapePath(shape: SeatShapeName, cx: number, cy: number, r: number): string {
  const poly = (points: [number, number][]) => `M${points.map(([x, y]) => `${cx + x * r},${cy + y * r}`).join('L')}Z`;
  const star = (spikes: number, inner: number) =>
    poly(
      Array.from({ length: spikes * 2 }, (_, i) => {
        const a = (Math.PI * i) / spikes - Math.PI / 2;
        const k = i % 2 === 0 ? 1 : inner;
        return [Math.cos(a) * k, Math.sin(a) * k] as [number, number];
      }),
    );
  switch (shape) {
    case 'triangle':
      return poly([
        [0, -1],
        [0.95, 0.75],
        [-0.95, 0.75],
      ]);
    case 'circle':
      return `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;
    case 'square':
      return poly([
        [-0.8, -0.8],
        [0.8, -0.8],
        [0.8, 0.8],
        [-0.8, 0.8],
      ]);
    case 'diamond':
      return poly([
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]);
    case 'star':
      return star(5, 0.45);
    case 'hexagon':
      return poly(Array.from({ length: 6 }, (_, i) => [Math.cos((Math.PI / 3) * i), Math.sin((Math.PI / 3) * i)] as [number, number]));
    case 'plus':
      return poly([
        [-0.3, -1],
        [0.3, -1],
        [0.3, -0.3],
        [1, -0.3],
        [1, 0.3],
        [0.3, 0.3],
        [0.3, 1],
        [-0.3, 1],
        [-0.3, 0.3],
        [-1, 0.3],
        [-1, -0.3],
        [-0.3, -0.3],
      ]);
    case 'heart':
      return `M${cx},${cy + 0.9 * r}C${cx - 1.3 * r},${cy - 0.1 * r} ${cx - 0.6 * r},${cy - 1.1 * r} ${cx},${cy - 0.35 * r}C${cx + 0.6 * r},${cy - 1.1 * r} ${cx + 1.3 * r},${cy - 0.1 * r} ${cx},${cy + 0.9 * r}Z`;
    case 'bolt':
      return poly([
        [0.2, -1],
        [-0.7, 0.15],
        [-0.05, 0.15],
        [-0.2, 1],
        [0.7, -0.15],
        [0.05, -0.15],
      ]);
    case 'ring':
      return `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0ZM${cx - 0.5 * r},${cy}a${0.5 * r},${0.5 * r} 0 1,1 ${r},0a${0.5 * r},${0.5 * r} 0 1,1 ${-r},0Z`;
  }
}

/** A seat's colour and shape as a small inline icon. */
export function SeatShape({ seat, size = 14, title }: { seat: number; size?: number; title?: string }) {
  const style = seatStyle(seat);
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={title ?? `${style.name} ${style.shape}`} className="inline-block shrink-0">
      <path d={seatShapePath(style.shape, 10, 10, 8)} fill={style.color} fillRule="evenodd" />
    </svg>
  );
}
