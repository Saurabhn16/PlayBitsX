import { useEffect, useRef, type PointerEvent } from 'react';
import { DRAW_CANVAS, DrawEvents } from '@bitlobby/contracts/games/draw';
import type { DrawingItem } from '@bitlobby/contracts/games/draw';
import { paintAll, paintItem } from '../utilities/canvas';

export type DrawTool = 'brush' | 'eraser' | 'fill';
export interface DrawPen {
  tool: DrawTool;
  colour: number;
  size: number;
}

const ERASER = 1; // white
const FLUSH_MS = 50; // ~20 messages a second, well inside the relay limit
const MAX_PAIRS = 79;

/**
 * The 800 × 600 drawing surface. Everyone paints from the same list of relayed
 * operations; the drawer's strokes are painted as the pointer moves and sent
 * in small pieces.
 */
export function DrawCanvas({ items, generation, pen, onSend, className, label }: { items: readonly DrawingItem[]; generation: number; pen: DrawPen | null; onSend?(event: string, data: unknown): void; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const painted = useRef({ generation: -1, count: 0 });
  const stroke = useRef<{ id: number; c: number; w: number; pending: number[]; last: [number, number] | null; timer: number | null; sent: boolean } | null>(null);
  // Stroke ids only need to differ from the stroke before, so undo can tell them apart.
  const nextId = useRef(Math.floor(Math.random() * 900_000));

  useEffect(() => {
    const ctx = ref.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const state = painted.current;
    if (state.generation !== generation || state.count > items.length) paintAll(ctx, items);
    else for (const item of items.slice(state.count)) paintItem(ctx, item);
    painted.current = { generation, count: items.length };
  }, [items, generation]);

  const point = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = ref.current!.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * DRAW_CANVAS.width);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * DRAW_CANVAS.height);
    return [Math.max(0, Math.min(DRAW_CANVAS.width, x)), Math.max(0, Math.min(DRAW_CANVAS.height, y))];
  };

  function flush() {
    const s = stroke.current;
    if (!s) return;
    if (s.timer !== null) clearTimeout(s.timer);
    s.timer = null;
    if (s.pending.length === 0) return;
    const data = { id: s.id, c: s.c, w: s.w, p: s.pending };
    s.pending = s.last ? [...s.last] : [];
    s.sent = true;
    // Already on screen: count it as painted before it lands in the list.
    painted.current.count += 1;
    onSend?.(DrawEvents.stroke, data);
  }

  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (!pen) return;
    e.preventDefault();
    const [x, y] = point(e);
    if (pen.tool === 'fill') {
      onSend?.(DrawEvents.fill, { x, y, c: pen.colour });
      return;
    }
    ref.current!.setPointerCapture(e.pointerId);
    const c = pen.tool === 'eraser' ? ERASER : pen.colour;
    stroke.current = { id: nextId.current++ % 1_000_000, c, w: pen.size, pending: [x, y], last: [x, y], timer: null, sent: false };
    const ctx = ref.current!.getContext('2d')!;
    paintItem(ctx, { c, w: pen.size, p: [x, y] });
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const s = stroke.current;
    if (!s || !s.last) return;
    const [x, y] = point(e);
    if (x === s.last[0] && y === s.last[1]) return;
    paintItem(ref.current!.getContext('2d')!, { c: s.c, w: s.w, p: [...s.last, x, y] });
    s.pending.push(x, y);
    s.last = [x, y];
    if (s.pending.length >= MAX_PAIRS * 2) flush();
    else if (s.timer === null) s.timer = window.setTimeout(flush, FLUSH_MS);
  }
  function up() {
    if (!stroke.current) return;
    // A tap is a dot; after pieces were sent, the carried-over last point alone adds nothing.
    if (stroke.current.sent && stroke.current.pending.length === 2) stroke.current.pending = [];
    flush();
    stroke.current = null;
  }

  return (
    <canvas
      ref={ref}
      width={DRAW_CANVAS.width}
      height={DRAW_CANVAS.height}
      className={className ?? `h-auto w-full rounded-xl bg-white ${pen ? (pen.tool === 'fill' ? 'cursor-cell' : 'cursor-crosshair') : ''} touch-none`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      data-testid="draw-canvas"
      data-items={items.length}
      aria-label={label ?? (pen ? 'Drawing canvas: draw here' : 'The drawing')}
      role="img"
    />
  );
}

/** A finished drawing, read-only (gallery, history). */
export function DrawingImage({ items, label }: { items: readonly DrawingItem[]; label: string }) {
  return <DrawCanvas items={items} generation={0} pen={null} className="h-auto w-full rounded-lg bg-white" label={label} />;
}
