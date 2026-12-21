import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';

export interface DragDelta {
  dx: number;
  dy: number;
}

interface DragHandlers {
  onStart?(): void;
  onMove(delta: DragDelta): void;
  onEnd(delta: DragDelta, moved: boolean): void;
}

const THRESHOLD_PX = 5;

/**
 * Pointer drag for mouse, pen and touch. The pointer is captured by the
 * handle, so moves and the release never reach the game board underneath,
 * and the click that follows a real drag is swallowed. Presses on buttons
 * and inputs inside the handle are left alone.
 */
export function usePointerDrag(handlers: DragHandlers): (e: ReactPointerEvent<HTMLElement>) => void {
  const ref = useRef(handlers);
  ref.current = handlers;

  return useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.currentTarget;
    const interactive = (e.target as Element).closest('button, input, select, a, [data-no-drag]');
    if (interactive && interactive !== el && el.contains(interactive)) return;

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    el.setPointerCapture(pointerId);

    const delta = (ev: PointerEvent): DragDelta => ({ dx: ev.clientX - startX, dy: ev.clientY - startY });
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const d = delta(ev);
      if (!moved) {
        if (Math.hypot(d.dx, d.dy) < THRESHOLD_PX) return;
        moved = true;
        ref.current.onStart?.();
      }
      ev.preventDefault();
      ref.current.onMove(d);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      if (moved) {
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      }
      ref.current.onEnd(delta(ev), moved);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }, []);
}
