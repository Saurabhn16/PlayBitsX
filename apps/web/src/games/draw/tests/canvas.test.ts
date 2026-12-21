import { describe, expect, it } from 'vitest';
import { DrawEvents } from '@bitlobby/contracts/games/draw';
import { applyRelay, floodFillPixels, type CanvasOp } from '../utilities/canvas';

const stroke = (id: number) => ({ id, c: 0, w: 1, p: [1, 1, 2, 2] });

describe('canvas relay', () => {
  it('undo removes the whole last stroke, or the last fill', () => {
    let ops: CanvasOp[] = [];
    for (const [event, data] of [
      [DrawEvents.stroke, stroke(1)],
      [DrawEvents.fill, { x: 1, y: 1, c: 3 }],
      [DrawEvents.stroke, stroke(2)],
      [DrawEvents.stroke, stroke(2)],
    ] as const)
      ops = applyRelay(ops, event, data);
    expect(ops).toHaveLength(4);
    ops = applyRelay(ops, DrawEvents.undo, {});
    expect(ops.map((o) => o.kind)).toEqual(['stroke', 'fill']);
    ops = applyRelay(ops, DrawEvents.undo, {});
    expect(ops.map((o) => o.kind)).toEqual(['stroke']);
    expect(applyRelay(ops, DrawEvents.clear, {})).toEqual([]);
    expect(applyRelay([], DrawEvents.undo, {})).toEqual([]);
  });

  it('flood fills a closed region and stops at its walls', () => {
    // 5 × 5 white, with a black wall down column 2.
    const w = 5;
    const px = new Uint8ClampedArray(w * w * 4).fill(255);
    for (let y = 0; y < w; y++) px.set([0, 0, 0, 255], (y * w + 2) * 4);
    floodFillPixels(px, w, w, 0, 0, [255, 0, 0]);
    const colourAt = (x: number, y: number) => Array.from(px.slice((y * w + x) * 4, (y * w + x) * 4 + 3));
    expect(colourAt(0, 4)).toEqual([255, 0, 0]);
    expect(colourAt(1, 2)).toEqual([255, 0, 0]);
    expect(colourAt(2, 2)).toEqual([0, 0, 0]);
    expect(colourAt(4, 4)).toEqual([255, 255, 255]);
  });
});
