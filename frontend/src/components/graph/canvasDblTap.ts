import type { MouseEvent, PointerEvent } from 'react';

export type CanvasDblDetail = {
  flowX: number;
  flowY: number;
  screenX: number;
  screenY: number;
};

export function emitCanvasDblclick(detail: CanvasDblDetail) {
  window.dispatchEvent(new CustomEvent('argus:canvas-dblclick', { detail }));
}

export function isCanvasChromeTarget(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null;
  if (!t?.closest) return false;
  return !!(
    t.closest('.react-flow__node') ||
    t.closest('.react-flow__edge') ||
    t.closest('.react-flow__controls') ||
    t.closest('.react-flow__minimap') ||
    t.closest('.entity-type-menu') ||
    t.closest('.canvas-toolbar')
  );
}

/** Double-tap detector for touch: second tap within ms and px radius. */
export function makeDoubleTapTracker(windowMs = 380, radiusPx = 48) {
  let last: { t: number; x: number; y: number } | null = null;
  return {
    onPointerDown(e: PointerEvent, emit: (x: number, y: number) => void): boolean {
      if (e.pointerType !== 'touch') return false;
      if (isCanvasChromeTarget(e.target)) return false;
      const now = Date.now();
      if (last && now - last.t < windowMs && Math.hypot(e.clientX - last.x, e.clientY - last.y) < radiusPx) {
        last = null;
        emit(e.clientX, e.clientY);
        return true;
      }
      last = { t: now, x: e.clientX, y: e.clientY };
      return false;
    },
    onDoubleClick(e: MouseEvent, emit: (x: number, y: number) => void): boolean {
      if (isCanvasChromeTarget(e.target)) return false;
      emit(e.clientX, e.clientY);
      return true;
    },
  };
}
