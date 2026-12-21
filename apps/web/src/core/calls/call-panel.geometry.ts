/**
 * Pure geometry for the floating call panel: docking to a viewport corner,
 * clamping inside the usable area, and aspect-preserving resizing.
 */
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type PanelMode = 'expanded' | 'compact' | 'minimized' | 'fullscreen';
export type SizedMode = 'expanded' | 'compact';

/** Usable viewport area (CSS px): below the header, above the mobile tab bar, inside safe areas. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
/** The panel always sits in a corner of the usable area, so it stays clear of the board. */
export interface Placement {
  corner: Corner;
}

export const VIDEO_ASPECT = 16 / 9;
export const MINIMIZED_SIZE = 56;
export const PANEL_LIMITS: Record<SizedMode, { min: number; max: number }> = {
  expanded: { min: 240, max: 560 },
  compact: { min: 144, max: 320 },
};
/** Fixed chrome heights (px) around the 16:9 video area. */
export const CHROME = {
  header: 36,
  thumbnails: 64,
  controls: 52,
  compactControls: 40,
} as const;

export function panelHeight(mode: SizedMode, width: number, hasThumbnails: boolean): number {
  const video = Math.round(width / VIDEO_ASPECT);
  if (mode === 'compact') return video + CHROME.compactControls;
  return CHROME.header + video + (hasThumbnails ? CHROME.thumbnails : 0) + CHROME.controls;
}

function chromeHeight(mode: SizedMode, hasThumbnails: boolean): number {
  return panelHeight(mode, 0, hasThumbnails);
}

/** Applies min/max width and keeps the whole panel (width and derived height) inside the bounds. */
export function fitWidth(mode: SizedMode, width: number, bounds: Bounds, hasThumbnails: boolean): number {
  const limits = PANEL_LIMITS[mode];
  const availableWidth = bounds.right - bounds.left;
  const availableVideoHeight = bounds.bottom - bounds.top - chromeHeight(mode, hasThumbnails);
  const max = Math.min(limits.max, availableWidth, Math.floor(availableVideoHeight * VIDEO_ASPECT));
  return Math.round(Math.max(Math.min(width, max), Math.min(limits.min, availableWidth)));
}

export function clampPoint(point: Point, size: Size, bounds: Bounds): Point {
  const maxX = Math.max(bounds.left, bounds.right - size.width);
  const maxY = Math.max(bounds.top, bounds.bottom - size.height);
  return {
    x: Math.min(Math.max(point.x, bounds.left), maxX),
    y: Math.min(Math.max(point.y, bounds.top), maxY),
  };
}

export function positionFor(placement: Placement, size: Size, bounds: Bounds): Point {
  const x = placement.corner.endsWith('left') ? bounds.left : bounds.right - size.width;
  const y = placement.corner.startsWith('top') ? bounds.top : bounds.bottom - size.height;
  return clampPoint({ x, y }, size, bounds);
}

/** Snaps a dropped panel to the corner nearest its centre. */
export function placementFor(point: Point, size: Size, bounds: Bounds): Placement {
  const p = clampPoint(point, size, bounds);
  const left = p.x + size.width / 2 < (bounds.left + bounds.right) / 2;
  const top = p.y + size.height / 2 < (bounds.top + bounds.bottom) / 2;
  return { corner: `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}` };
}

/** The resize handle sits on the corner opposite the docked one, so the docked edges stay put. */
export function handleCorner(corner: Corner): Corner {
  const vertical = corner.startsWith('top') ? 'bottom' : 'top';
  const horizontal = corner.endsWith('left') ? 'right' : 'left';
  return `${vertical}-${horizontal}`;
}

/**
 * New width after dragging the handle by (dx, dy). Vertical movement is
 * converted through the video aspect ratio; the larger change wins.
 */
export function resizedWidth(startWidth: number, dx: number, dy: number, handle: Corner): number {
  const sx = handle.endsWith('right') ? 1 : -1;
  const sy = handle.startsWith('bottom') ? 1 : -1;
  const fromX = sx * dx;
  const fromY = sy * dy * VIDEO_ASPECT;
  return startWidth + (Math.abs(fromX) >= Math.abs(fromY) ? fromX : fromY);
}

export interface PanelLayoutState {
  mode: PanelMode;
  /** Mode to restore from minimized/fullscreen. */
  lastSizedMode: SizedMode;
  placement: Placement;
  widths: Record<SizedMode, number>;
}

/**
 * Desktop: expanded in the top-right, over the side column. Tablets: compact in the
 * top-right, above the board. Phones: compact above the tab bar.
 */
export function defaultPanelLayout(viewportWidth: number): PanelLayoutState {
  const phone = viewportWidth < 640;
  const mode: SizedMode = viewportWidth < 1024 ? 'compact' : 'expanded';
  return {
    mode,
    lastSizedMode: mode,
    placement: { corner: phone ? 'bottom-right' : 'top-right' },
    widths: { expanded: viewportWidth < 1024 ? 260 : 300, compact: phone ? 152 : 184 },
  };
}
