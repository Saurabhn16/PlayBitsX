import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { boxCount, lineCount, lineGeometry } from '@bitlobby/contracts/games/squares';
import { seatShapePath } from '../../../shared/components/seat-shape';
import { seatStyle } from '../../../shared/constants/seats';
import { boardSize, CELL, describeLine, dotX, dotY, hitArea, neighbourLine, type Direction } from '../utilities/board';

export interface SquaresBoardProps {
  gridSize: number;
  /** Per line: who drew it, or null. */
  lines: readonly (string | null)[];
  /** Per box: who completed it, or null. */
  boxes: readonly (string | null)[];
  /** Seat of each player id, for colours and shapes. */
  seatOf: ReadonlyMap<string, number>;
  /** The viewer's seat, for the hover preview. */
  mySeat?: number;
  lastLine?: number | null;
  /** Lines can be drawn now. */
  interactive?: boolean;
  /** Touch: first tap selects, second tap on the same line draws. */
  confirmTaps?: boolean;
  onDraw?(line: number): void;
  size?: 'md' | 'sm';
}

/**
 * Dots-and-boxes board as SVG. Every open line has a diamond-shaped tap area,
 * so the whole board is a target; arrow keys move between lines and Enter draws.
 */
export function SquaresBoard({ gridSize: n, lines, boxes, seatOf, mySeat, lastLine = null, interactive = false, confirmTaps = false, onDraw, size = 'md' }: SquaresBoardProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const extent = boardSize(n);
  const colorOf = (owner: string | null) => (owner ? seatStyle(seatOf.get(owner) ?? 0).color : undefined);
  const preview = mySeat === undefined ? '#94a3b8' : seatStyle(mySeat).color;

  function tap(line: number, e: PointerEvent) {
    if (!interactive || lines[line] !== null) return;
    if (confirmTaps && e.pointerType !== 'mouse' && selected !== line) {
      setSelected(line);
      return;
    }
    setSelected(null);
    onDraw?.(line);
  }

  function key(e: KeyboardEvent) {
    const current = focused ?? 0;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      setFocused(neighbourLine(n, current, e.key as Direction));
    } else if ((e.key === 'Enter' || e.key === ' ') && interactive && focused !== null && lines[focused] === null) {
      e.preventDefault();
      onDraw?.(focused);
    }
  }

  const segment = (line: number) => {
    const { from, to } = lineGeometry(n, line);
    return { x1: dotX(from[1]), y1: dotY(from[0]), x2: dotX(to[1]), y2: dotY(to[0]) };
  };
  const highlighted = (selected ?? hover) !== null && interactive ? (selected ?? hover)! : null;

  return (
    <div className={size === 'sm' ? 'w-full max-w-60' : 'w-full max-w-[min(34rem,100%)]'}>
      <svg
        viewBox={`0 0 ${extent} ${extent}`}
        className="h-auto w-full touch-manipulation select-none outline-none"
        role="application"
        aria-label={`Connect Square board, ${n} by ${n} boxes`}
        tabIndex={size === 'sm' ? -1 : 0}
        onKeyDown={key}
        onFocus={() => setFocused((f) => f ?? 0)}
        onBlur={() => setFocused(null)}
        data-testid={size === 'md' ? 'squares-board' : undefined}
      >
        {/* Claimed boxes: owner colour plus owner shape, so colour is never the only cue. */}
        {Array.from({ length: boxCount(n) }, (_, box) => {
          const owner = boxes[box] ?? null;
          if (!owner) return null;
          const r = Math.floor(box / n);
          const c = box % n;
          const seat = seatOf.get(owner) ?? 0;
          return (
            <g key={`${box}-${owner}`} className="animate-pop" style={{ transformOrigin: `${dotX(c) + CELL / 2}px ${dotY(r) + CELL / 2}px` }} data-box={box} data-owner={owner}>
              <rect x={dotX(c) + 6} y={dotY(r) + 6} width={CELL - 12} height={CELL - 12} rx={10} fill={colorOf(owner)} opacity={0.32} />
              <path d={seatShapePath(seatStyle(seat).shape, dotX(c) + CELL / 2, dotY(r) + CELL / 2, 16)} fill={colorOf(owner)} fillRule="evenodd" />
            </g>
          );
        })}

        {Array.from({ length: lineCount(n) }, (_, line) => {
          const owner = lines[line] ?? null;
          const seg = segment(line);
          if (owner) {
            return (
              <line
                key={line}
                {...seg}
                stroke={colorOf(owner)}
                strokeWidth={line === lastLine ? 13 : 10}
                strokeLinecap="round"
                className={line === lastLine ? 'animate-pulse' : undefined}
                data-line={line}
                data-owner={owner}
              />
            );
          }
          const active = line === highlighted || line === focused;
          return <line key={line} {...seg} stroke={active ? preview : 'rgba(255,255,255,0.09)'} strokeWidth={active ? 9 : 4} strokeLinecap="round" strokeDasharray={active ? undefined : '2 10'} opacity={active ? 0.75 : 1} />;
        })}

        {/* Tap areas on top of everything except the dots. */}
        {interactive &&
          Array.from({ length: lineCount(n) }, (_, line) =>
            lines[line] === null ? (
              <polygon
                key={line}
                points={hitArea(n, line)}
                fill="transparent"
                className="cursor-pointer"
                data-open-line={line}
                aria-label={describeLine(n, line)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(line)}
                onPointerLeave={() => setHover((h) => (h === line ? null : h))}
                onPointerUp={(e) => tap(line, e)}
              />
            ) : null,
          )}

        {Array.from({ length: (n + 1) * (n + 1) }, (_, i) => (
          <circle key={i} cx={dotX(i % (n + 1))} cy={dotY(Math.floor(i / (n + 1)))} r={8} fill="#e6e9f5" pointerEvents="none" />
        ))}
      </svg>
      <p className="sr-only" aria-live="polite">
        {focused !== null && `${describeLine(n, focused)}, ${lines[focused] ? 'drawn' : 'open'}`}
      </p>
    </div>
  );
}
