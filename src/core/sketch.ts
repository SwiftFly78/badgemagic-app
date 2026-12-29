import {
  type Bitmap,
  type Box,
  blank,
  clearBox,
  clone,
  combine,
  crop,
  insertColumns,
  isEmpty,
  plot,
  ROWS,
  removeColumns,
  resize,
  sameBitmap,
  widthOf,
} from "./bitmap";
import type { Point } from "./shapes";

/** The state of the pixel editor. All functions return a new state. */

export interface Selection {
  box: Box;
  /** Pixels that were picked up and lie above the picture. */
  floating: Bitmap | null;
  /** Dark pixels of the floating picture cover what is below. */
  solid: boolean;
}

export interface Sketch {
  frames: readonly Bitmap[];
  /** The frame that is edited. */
  at: number;
  selection: Selection | null;
}

export const MAX_WIDTH = 2048;
export const MAX_FRAMES = 144;

export function newSketch(frames: readonly Bitmap[]): Sketch {
  return { frames: frames.length ? frames : [blank(44)], at: 0, selection: null };
}

export function frameOf({ frames, at }: Sketch): Bitmap {
  return frames[at]!;
}

function withFrame(sketch: Sketch, frame: Bitmap): Sketch {
  if (sameBitmap(frame, frameOf(sketch))) return sketch;
  return { ...sketch, frames: sketch.frames.with(sketch.at, frame) };
}

/** The current frame as it looks with the floating pixels. */
export function visible(sketch: Sketch): Bitmap {
  const { selection } = sketch;
  const frame = frameOf(sketch);
  if (!selection?.floating) return frame;
  const { box, floating, solid } = selection;
  return combine(frame, floating, box.x, box.y, solid ? "replace" : "add");
}

/** All frames with the floating pixels put down. */
export function finished(sketch: Sketch): readonly Bitmap[] {
  return drop(sketch).frames;
}

/** Puts the floating pixels down and removes the selection. */
export function drop(sketch: Sketch): Sketch {
  if (!sketch.selection) return sketch;
  return { ...withFrame(sketch, visible(sketch)), selection: null };
}

/** Lights or darkens single pixels. */
export function paint(sketch: Sketch, points: readonly Point[], on: boolean): Sketch {
  const frame = clone(frameOf(sketch));
  for (const { x, y } of points) plot(frame, x, y, on);
  return withFrame(sketch, frame);
}

export function paintMask(sketch: Sketch, mask: Bitmap, on: boolean): Sketch {
  return withFrame(sketch, combine(frameOf(sketch), mask, 0, 0, on ? "add" : "erase"));
}

export function select(sketch: Sketch, box: Box): Sketch {
  const dropped = drop(sketch);
  const width = widthOf(frameOf(dropped));
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const right = Math.min(width, box.x + box.width);
  const bottom = Math.min(ROWS, box.y + box.height);
  if (right <= x || bottom <= y) return dropped;
  return {
    ...dropped,
    selection: {
      box: { x, y, width: right - x, height: bottom - y },
      floating: null,
      solid: false,
    },
  };
}

export function selectAll(sketch: Sketch): Sketch {
  return select(sketch, { x: 0, y: 0, width: widthOf(frameOf(sketch)), height: ROWS });
}

/** Picks up the selected pixels. */
function lift(sketch: Sketch): Sketch {
  const { selection } = sketch;
  if (!selection || selection.floating) return sketch;
  const frame = frameOf(sketch);
  return {
    ...withFrame(sketch, clearBox(frame, selection.box)),
    selection: { ...selection, floating: crop(frame, selection.box) },
  };
}

export function moveSelection(sketch: Sketch, x: number, y: number): Sketch {
  const lifted = lift(sketch);
  const { selection } = lifted;
  if (!selection) return sketch;
  return { ...lifted, selection: { ...selection, box: { ...selection.box, x, y } } };
}

export function selectedPicture(sketch: Sketch): Bitmap | null {
  const { selection } = sketch;
  if (!selection) return null;
  return selection.floating ?? crop(frameOf(sketch), selection.box);
}

/** Changes the selected part, or the whole frame when nothing is selected. */
export function change(sketch: Sketch, edit: (picture: Bitmap) => Bitmap): Sketch {
  if (!sketch.selection) return withFrame(sketch, edit(frameOf(sketch)));
  const lifted = lift(sketch);
  const selection = lifted.selection!;
  const { box } = selection;
  const floating = edit(selection.floating!);
  const width = widthOf(floating);
  return {
    ...lifted,
    selection: {
      ...selection,
      floating,
      box: {
        x: box.x + Math.round((box.width - width) / 2),
        y: box.y + Math.round((box.height - floating.height) / 2),
        width,
        height: floating.height,
      },
    },
  };
}

export function removeSelected(sketch: Sketch): Sketch {
  const { selection } = sketch;
  if (!selection) return sketch;
  if (selection.floating) return { ...sketch, selection: null };
  return {
    ...withFrame(sketch, clearBox(frameOf(sketch), selection.box)),
    selection: null,
  };
}

export function setSolid(sketch: Sketch, solid: boolean): Sketch {
  if (!sketch.selection) return sketch;
  return { ...sketch, selection: { ...sketch.selection, solid } };
}

/** Lays a picture above the frame, ready to be moved. The frame grows when it may. */
export function stamp(
  sketch: Sketch,
  picture: Bitmap,
  { x, y }: Point,
  fixedWidth: boolean,
): Sketch {
  const width = widthOf(picture);
  if (!width) return sketch;
  let base = drop(sketch);
  const room = widthOf(frameOf(base));
  if (!fixedWidth && width > room) base = setWidth(base, width);
  const free = widthOf(frameOf(base)) - width;
  const box = {
    x: Math.max(0, Math.min(free, Math.round(x))),
    y: Math.max(0, Math.min(ROWS - picture.height, Math.round(y))),
    width,
    height: picture.height,
  };
  return { ...base, selection: { box, floating: picture, solid: false } };
}

export function setWidth(sketch: Sketch, width: number): Sketch {
  const wanted = Math.max(1, Math.min(MAX_WIDTH, Math.round(width)));
  const dropped = drop(sketch);
  if (wanted === widthOf(frameOf(dropped))) return sketch;
  return withFrame(dropped, resize(frameOf(dropped), wanted));
}

/** Makes room in front of a column. */
export function addColumns(sketch: Sketch, at: number, count: number): Sketch {
  const dropped = drop(sketch);
  if (widthOf(frameOf(dropped)) + count > MAX_WIDTH) return sketch;
  return withFrame(dropped, insertColumns(frameOf(dropped), at, count));
}

/** Cuts the selected columns out, the rest moves together. */
export function cutColumns(sketch: Sketch): Sketch {
  const { selection } = sketch;
  if (!selection) return sketch;
  const base = selection.floating ? { ...sketch, selection: null } : sketch;
  const frame = frameOf(base);
  const count = Math.min(selection.box.width, widthOf(frame) - 1);
  if (count < 1) return sketch;
  return { ...withFrame(base, removeColumns(frame, selection.box.x, count)), selection: null };
}

export function showFrame(sketch: Sketch, at: number): Sketch {
  const wanted = Math.max(0, Math.min(sketch.frames.length - 1, at));
  if (wanted === sketch.at) return sketch;
  return { ...drop(sketch), at: wanted };
}

/** Adds frames behind the current one and shows the last of them. */
export function addFrames(sketch: Sketch, frames: readonly Bitmap[]): Sketch {
  const dropped = drop(sketch);
  const added = frames.slice(0, MAX_FRAMES - dropped.frames.length);
  if (!added.length) return sketch;
  return {
    ...dropped,
    frames: dropped.frames.toSpliced(dropped.at + 1, 0, ...added),
    at: dropped.at + added.length,
  };
}

export function removeFrame(sketch: Sketch): Sketch {
  if (sketch.frames.length < 2) return sketch;
  const frames = sketch.frames.toSpliced(sketch.at, 1);
  return { frames, at: Math.min(sketch.at, frames.length - 1), selection: null };
}

export function moveFrame(sketch: Sketch, to: number): Sketch {
  const dropped = drop(sketch);
  const { frames, at } = dropped;
  const wanted = Math.max(0, Math.min(frames.length - 1, to));
  if (wanted === at) return sketch;
  return {
    ...dropped,
    frames: frames.toSpliced(at, 1).toSpliced(wanted, 0, frames[at]!),
    at: wanted,
  };
}

export function isBlankSketch(sketch: Sketch): boolean {
  return !sketch.selection?.floating && sketch.frames.every(isEmpty);
}

/** Steps for undo and redo. */
export interface Timeline {
  past: readonly Sketch[];
  now: Sketch;
  future: readonly Sketch[];
}

const MAX_STEPS = 300;

export function newTimeline(sketch: Sketch): Timeline {
  return { past: [], now: sketch, future: [] };
}

/** `before` is the state before a longer action such as a stroke. */
export function record(timeline: Timeline, next: Sketch, before = timeline.now): Timeline {
  if (next === before) return { ...timeline, now: next };
  // Marking an area changes no pixel, so it is no step of its own.
  const same =
    next.frames === before.frames && !next.selection?.floating && !before.selection?.floating;
  if (same) return { ...timeline, now: next };
  return { past: [...timeline.past, before].slice(-MAX_STEPS), now: next, future: [] };
}

export function back({ past, now, future }: Timeline): Timeline {
  const previous = past.at(-1);
  if (!previous) return { past, now, future };
  return { past: past.slice(0, -1), now: previous, future: [now, ...future] };
}

export function forth({ past, now, future }: Timeline): Timeline {
  const [next, ...rest] = future;
  if (!next) return { past, now, future };
  return { past: [...past, now], now: next, future: rest };
}
