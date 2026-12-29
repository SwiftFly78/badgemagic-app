import { type Box, ROWS } from "~/core/bitmap";
import type { Point } from "~/core/shapes";

/** Which part of the picture is visible. */
export interface View {
  /** Size of one LED on the screen. */
  pitch: number;
  /** The place in the picture that is at the left upper corner of the screen. */
  x: number;
  y: number;
}

export interface Area {
  width: number;
  height: number;
}

const MIN_PITCH = 4;
const MAX_PITCH = 64;
/** Empty LEDs that may be seen beside the picture. */
const EDGE = 1.5;

function clampAxis(start: number, visible: number, length: number): number {
  if (length + 2 * EDGE >= visible)
    return Math.max(-EDGE, Math.min(length + EDGE - visible, start));
  return (length - visible) / 2;
}

/** Keeps the picture on the screen, small ones are centered. */
export function clampView({ pitch, x, y }: View, area: Area, columns: number): View {
  const size = Math.max(MIN_PITCH, Math.min(MAX_PITCH, pitch));
  return {
    pitch: size,
    x: clampAxis(x, area.width / size, columns),
    y: clampAxis(y, area.height / size, ROWS),
  };
}

/** The whole width when that is big enough to work with, otherwise the full height. */
export function firstView(area: Area, columns: number, touch: boolean): View {
  const wide = area.width / (Math.min(columns, 44) + 2 * EDGE);
  const high = area.height / (ROWS + 2 * EDGE);
  const pitch = Math.min(high, Math.max(wide, touch ? 22 : 12));
  return clampView({ pitch, x: -EDGE, y: -EDGE }, area, columns);
}

/** Changes the size, the given place on the screen stays where it is. */
export function zoomAt(view: View, factor: number, at: Point, area: Area, columns: number): View {
  const pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, view.pitch * factor));
  const x = view.x + at.x / view.pitch - at.x / pitch;
  const y = view.y + at.y / view.pitch - at.y / pitch;
  return clampView({ pitch, x, y }, area, columns);
}

export function cellAt(view: View, at: Point): Point {
  return {
    x: Math.floor(view.x + at.x / view.pitch),
    y: Math.floor(view.y + at.y / view.pitch),
  };
}

export function isInside({ x, y }: Point, box: Box): boolean {
  return x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;
}

/** With the shift key lines go straight and shapes get equal sides. */
export function straighten(from: Point, to: Point, line: boolean): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  if (line && Math.min(Math.abs(dx), Math.abs(dy)) * 2 < size)
    return Math.abs(dx) > Math.abs(dy) ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  return { x: from.x + size * (Math.sign(dx) || 1), y: from.y + size * (Math.sign(dy) || 1) };
}

/** The pixels a round brush covers. */
export function brushPoints({ x, y }: Point, size: number): Point[] {
  const start = -Math.floor((size - 1) / 2);
  const points: Point[] = [];
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) points.push({ x: x + start + dx, y: y + start + dy });
  return points;
}

/** Moves the picture so that the box can be seen. */
export function reveal(view: View, box: Box, area: Area, columns: number): View {
  const visible = area.width / view.pitch;
  let { x } = view;
  if (box.x < x) x = box.x - 1;
  else if (box.x + box.width > x + visible)
    x = Math.min(box.x - 1, box.x + box.width - visible + 1);
  else return view;
  return clampView({ ...view, x }, area, columns);
}
