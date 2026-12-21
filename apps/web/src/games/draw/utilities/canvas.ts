import { DRAW_CANVAS, DRAW_COLOURS, DRAW_SIZES, DrawEvents, type DrawFill, type Drawing, type DrawingItem, type DrawStroke } from '@bitlobby/contracts/games/draw';

/** A drawn unit, as relayed: a piece of a stroke, or a fill. */
export type CanvasOp = { kind: 'stroke'; data: DrawStroke } | { kind: 'fill'; data: DrawFill };

/**
 * Applies a relayed canvas message to the drawing, the same way the server
 * buffers it: undo removes the last stroke (all its pieces) or fill.
 */
export function applyRelay(ops: readonly CanvasOp[], event: string, data: unknown): CanvasOp[] {
  switch (event) {
    case DrawEvents.stroke:
      return [...ops, { kind: 'stroke', data: data as DrawStroke }];
    case DrawEvents.fill:
      return [...ops, { kind: 'fill', data: data as DrawFill }];
    case DrawEvents.undo: {
      const last = ops.at(-1);
      if (!last) return [...ops];
      if (last.kind === 'fill') return ops.slice(0, -1);
      let end = ops.length;
      while (end > 0 && ops[end - 1]!.kind === 'stroke' && (ops[end - 1]!.data as DrawStroke).id === last.data.id) end--;
      return ops.slice(0, end);
    }
    case DrawEvents.clear:
      return [];
    default:
      return [...ops];
  }
}

export const opItem = (op: CanvasOp): DrawingItem =>
  op.kind === 'stroke' ? { c: op.data.c, w: op.data.w, p: op.data.p } : { fill: true, x: op.data.x, y: op.data.y, c: op.data.c };

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/**
 * Scanline flood fill on RGBA pixels: recolours the region around (x, y)
 * whose colour is close to the start colour, so anti-aliased edges fill too.
 */
export function floodFillPixels(pixels: Uint8ClampedArray, width: number, height: number, x: number, y: number, colour: [number, number, number], tolerance = 60): void {
  const at = (px: number, py: number) => (py * width + px) * 4;
  const start = at(x, y);
  const target = [pixels[start]!, pixels[start + 1]!, pixels[start + 2]!];
  if (Math.abs(target[0]! - colour[0]) + Math.abs(target[1]! - colour[1]) + Math.abs(target[2]! - colour[2]) === 0) return;
  const matches = (i: number) =>
    Math.abs(pixels[i]! - target[0]!) + Math.abs(pixels[i + 1]! - target[1]!) + Math.abs(pixels[i + 2]! - target[2]!) <= tolerance;
  const seen = new Uint8Array(width * height);
  const stack: Array<[number, number]> = [[x, y]];
  while (stack.length > 0) {
    const [sx, sy] = stack.pop()!;
    let left = sx;
    while (left > 0 && !seen[sy * width + left - 1] && matches(at(left - 1, sy))) left--;
    let up = false;
    let down = false;
    for (let px = left; px < width && !seen[sy * width + px] && matches(at(px, sy)); px++) {
      const i = at(px, sy);
      seen[sy * width + px] = 1;
      pixels[i] = colour[0];
      pixels[i + 1] = colour[1];
      pixels[i + 2] = colour[2];
      pixels[i + 3] = 255;
      for (const [ny, flag] of [[sy - 1, 'up'], [sy + 1, 'down']] as const) {
        if (ny < 0 || ny >= height) continue;
        const open = !seen[ny * width + px] && matches(at(px, ny));
        const was = flag === 'up' ? up : down;
        if (open && !was) stack.push([px, ny]);
        if (flag === 'up') up = open;
        else down = open;
      }
    }
  }
}

/** Paints one item onto a canvas in drawing units (800 × 600). */
export function paintItem(ctx: CanvasRenderingContext2D, item: DrawingItem): void {
  if ('fill' in item) {
    const image = ctx.getImageData(0, 0, DRAW_CANVAS.width, DRAW_CANVAS.height);
    const x = Math.min(item.x, DRAW_CANVAS.width - 1);
    const y = Math.min(item.y, DRAW_CANVAS.height - 1);
    floodFillPixels(image.data, DRAW_CANVAS.width, DRAW_CANVAS.height, x, y, rgb(DRAW_COLOURS[item.c] ?? '#000000'));
    ctx.putImageData(image, 0, 0);
    return;
  }
  const { p } = item;
  ctx.strokeStyle = ctx.fillStyle = DRAW_COLOURS[item.c] ?? '#000000';
  ctx.lineWidth = DRAW_SIZES[item.w] ?? 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (p.length === 2) {
    ctx.beginPath();
    ctx.arc(p[0]!, p[1]!, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0]!, p[1]!);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
  ctx.stroke();
}

export function paintAll(ctx: CanvasRenderingContext2D, items: readonly DrawingItem[]): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, DRAW_CANVAS.width, DRAW_CANVAS.height);
  for (const item of items) paintItem(ctx, item);
}

/** Saves a drawing as a PNG file. */
export function downloadDrawing(drawing: Drawing, name: string): void {
  const canvas = Object.assign(document.createElement('canvas'), { width: DRAW_CANVAS.width, height: DRAW_CANVAS.height });
  paintAll(canvas.getContext('2d')!, drawing.items);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement('a'), { href: url, download: `${name}.png` }).click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}
