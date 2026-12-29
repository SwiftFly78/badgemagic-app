import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Bitmap, getPixel, ROWS, widthOf } from "~/core/bitmap";
import { boxOf, drawShape, floodMask, linePoints, type Point, type Shape } from "~/core/shapes";
import {
  drop,
  frameOf,
  moveSelection,
  paint,
  paintMask,
  type Sketch,
  select,
  visible,
} from "~/core/sketch";
import { useText } from "~/i18n";
import { useLedColor } from "../parts/led-display";
import { paintLeds } from "../parts/leds";
import {
  type Area,
  brushPoints,
  cellAt,
  clampView,
  isInside,
  straighten,
  type View,
  zoomAt,
} from "./view";

export type Tool = "pencil" | "eraser" | "shape" | "fill" | "select" | "text";

type Action =
  | { kind: "paint"; on: boolean; last: Point; before: Sketch }
  | { kind: "shape" | "mark"; from: Point; to: Point; on: boolean; before: Sketch }
  | { kind: "move"; grab: Point; before: Sketch }
  | { kind: "pan"; from: Point; view: View };

interface Props {
  sketch: Sketch;
  tool: Tool;
  brush: number;
  shape: Shape;
  filled: boolean;
  /** The frame before, shown weakly behind the picture. */
  ghost?: Bitmap;
  /** Nothing can be changed while an animation plays. */
  locked: boolean;
  /** Marks where the display of the badge ends. */
  pages: boolean;
  view: View | null;
  area: Area;
  onView: (view: View) => void;
  onArea: (area: Area) => void;
  onLive: (sketch: Sketch) => void;
  onCommit: (sketch: Sketch, before: Sketch) => void;
}

const EDGE_PX = 28;

/** The enlarged display, everything is drawn here. */
export function CanvasView(props: Props) {
  const { sketch, tool, brush, shape, filled, ghost, locked, pages, view, area } = props;
  const t = useText();
  const color = useLedColor();
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; center: Point; view: View } | null>(null);
  const action = useRef<Action | null>(null);
  const live = useRef(sketch);
  const latest = useRef(props);
  latest.current = props;
  if (!action.current) live.current = sketch;
  const spaceDown = useRef(false);
  const edgeTimer = useRef<ReturnType<typeof setInterval>>(undefined);
  const [draft, setDraft] = useState<{ from: Point; to: Point; on: boolean } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [ants, setAnts] = useState(0);
  const { selection } = sketch;
  const picture = visible(sketch);
  const columns = widthOf(picture);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element.parentElement!;
      latest.current.onArea({ width, height });
    });
    observer.observe(element.parentElement!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!selection || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setAnts((now) => (now + 1) % 8), 90);
    return () => clearInterval(timer);
  }, [selection]);

  useEffect(() => {
    const element = canvas.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { view: now, area: size, onView, sketch: current } = latest.current;
      if (!now) return;
      const width = widthOf(frameOf(current));
      const box = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        const at = { x: event.clientX - box.left, y: event.clientY - box.top };
        onView(zoomAt(now, Math.exp(-event.deltaY / 240), at, size, width));
        return;
      }
      const step = event.deltaMode ? 24 : 1;
      const along = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      onView(clampView({ ...now, x: now.x + (along * step) / now.pitch }, size, width));
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === " ") spaceDown.current = event.type === "keydown";
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    return () => {
      element.removeEventListener("wheel", onWheel);
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
    };
  }, []);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const context = element.getContext("2d");
    if (!context || !view || !area.width) return;
    const ratio = devicePixelRatio;
    const width = Math.round(area.width * ratio);
    const height = Math.round(area.height * ratio);
    if (element.width !== width || element.height !== height)
      Object.assign(element, { width, height });
    context.clearRect(0, 0, width, height);
    const pitch = Math.max(2, Math.round(view.pitch * ratio));
    const left = Math.round(-view.x * view.pitch * ratio);
    const top = Math.round(-view.y * view.pitch * ratio);
    const toX = (x: number) => left + x * pitch;
    const toY = (y: number) => top + y * pitch;
    const from = Math.max(0, Math.floor(-left / pitch));
    const cols = Math.min(columns, Math.ceil((width - left) / pitch)) - from;

    context.fillStyle = "#ffffff0a";
    context.beginPath();
    context.roundRect(toX(0) - 2, toY(0) - 2, columns * pitch + 4, ROWS * pitch + 4, pitch * 0.35);
    context.fill();
    paintLeds(context, picture.columns, { pitch, color, from, cols, left, top, glows: false });

    context.lineWidth = Math.max(1, Math.round(ratio * 1.5));
    if (ghost) {
      context.strokeStyle = `${color}99`;
      for (let x = from; x < from + cols; x++)
        for (let y = 0; y < ROWS; y++) {
          if (!getPixel(ghost, x, y) || getPixel(picture, x, y)) continue;
          context.beginPath();
          context.arc(toX(x + 0.5), toY(y + 0.5), pitch * 0.27, 0, 2 * Math.PI);
          context.stroke();
        }
    }
    if (pages && columns > 44) {
      context.fillStyle = "#ffffff59";
      for (let x = 44; x < columns; x += 44)
        context.fillRect(
          toX(x) - Math.round(ratio / 2),
          toY(0) - 2,
          Math.round(ratio),
          ROWS * pitch + 4,
        );
    }

    const start = draft ?? (anchor && cursor ? { from: anchor, to: cursor, on: true } : null);
    if (start && tool === "shape") {
      const mask = drawShape(shape, start.from, start.to, filled, picture);
      context.globalAlpha = 0.8;
      for (let x = from; x < from + cols; x++)
        for (let y = 0; y < ROWS; y++) {
          if (!getPixel(mask, x, y)) continue;
          context.fillStyle = start.on ? color : "#50555f";
          context.beginPath();
          context.arc(toX(x + 0.5), toY(y + 0.5), pitch * 0.43, 0, 2 * Math.PI);
          context.fill();
        }
      context.globalAlpha = 1;
    }

    const marked = start && tool === "select" ? boxOf(start.from, start.to) : selection?.box;
    if (marked) {
      const box = [
        toX(marked.x),
        toY(marked.y),
        marked.width * pitch,
        marked.height * pitch,
      ] as const;
      context.lineWidth = Math.round(2 * ratio);
      context.strokeStyle = "#000";
      context.strokeRect(...box);
      context.strokeStyle = "#fff";
      context.setLineDash([4 * ratio, 4 * ratio]);
      context.lineDashOffset = -ants * ratio;
      context.strokeRect(...box);
      context.setLineDash([]);
    }

    const pointed =
      cursor ?? (tool === "pencil" || tool === "eraser" || tool === "fill" ? hover : null);
    if (pointed && !locked) {
      const size = tool === "pencil" || tool === "eraser" ? brush : 1;
      const [first] = brushPoints(pointed, size);
      context.lineWidth = Math.round(2 * ratio);
      context.strokeStyle = cursor ? "#fff" : "#ffffffb3";
      context.beginPath();
      context.roundRect(toX(first!.x), toY(first!.y), size * pitch, size * pitch, pitch * 0.3);
      context.stroke();
    }
  });

  const placeOf = (event: { clientX: number; clientY: number }): Point => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const showLive = (next: Sketch) => {
    live.current = next;
    props.onLive(next);
  };

  const begin = (cell: Point, erase: boolean) => {
    const before = live.current;
    const frame = frameOf(before);
    if (tool === "select") {
      const box = before.selection?.box;
      if (box && isInside(cell, box)) {
        action.current = {
          kind: "move",
          grab: { x: cell.x - box.x, y: cell.y - box.y },
          before,
        };
        return;
      }
      action.current = { kind: "mark", from: cell, to: cell, on: true, before };
      return;
    }
    const base = drop(before);
    if (tool === "fill") {
      if (!isInside(cell, { x: 0, y: 0, width: widthOf(frame), height: ROWS })) return;
      const mask = floodMask(frameOf(base), cell);
      props.onCommit(paintMask(base, mask, !getPixel(frameOf(base), cell.x, cell.y)), before);
      return;
    }
    if (tool === "shape") {
      action.current = { kind: "shape", from: cell, to: cell, on: !erase, before };
      setDraft({ from: cell, to: cell, on: !erase });
      return;
    }
    const on = tool === "pencil" && !erase && !getPixel(frameOf(base), cell.x, cell.y);
    action.current = { kind: "paint", on, last: cell, before };
    showLive(paint(base, brushPoints(cell, brush), on));
  };

  const proceed = (at: Point, straight: boolean) => {
    const now = action.current;
    const { view: currentView } = latest.current;
    if (!now || !currentView) return;
    if (now.kind === "pan") {
      const { from, view: start } = now;
      const x = start.x - (at.x - from.x) / start.pitch;
      const y = start.y - (at.y - from.y) / start.pitch;
      props.onView(clampView({ ...start, x, y }, area, columns));
      return;
    }
    const cell = cellAt(currentView, at);
    if (now.kind === "paint") {
      if (cell.x === now.last.x && cell.y === now.last.y) return;
      const points = linePoints(now.last, cell).flatMap((point) => brushPoints(point, brush));
      now.last = cell;
      showLive(paint(live.current, points, now.on));
    } else if (now.kind === "move") {
      const x = cell.x - now.grab.x;
      const y = cell.y - now.grab.y;
      const box = live.current.selection?.box;
      if (box && (box.x !== x || box.y !== y)) showLive(moveSelection(live.current, x, y));
    } else {
      now.to = straight ? straighten(now.from, cell, shape === "line" && tool === "shape") : cell;
      setDraft({ from: now.from, to: now.to, on: now.on });
    }
  };

  const finish = () => {
    clearInterval(edgeTimer.current);
    const now = action.current;
    action.current = null;
    setDraft(null);
    if (!now || now.kind === "pan") return;
    if (now.kind === "paint" || now.kind === "move") props.onCommit(live.current, now.before);
    else if (now.kind === "shape") {
      const base = drop(now.before);
      const mask = drawShape(shape, now.from, now.to, filled, frameOf(base));
      props.onCommit(paintMask(base, mask, now.on), now.before);
    } else {
      const tapped = now.from.x === now.to.x && now.from.y === now.to.y;
      const box = boxOf(now.from, now.to);
      props.onCommit(tapped ? drop(now.before) : select(now.before, box), now.before);
    }
  };

  /** Takes back what one finger has done when a second one starts to zoom. */
  const cancel = () => {
    clearInterval(edgeTimer.current);
    const now = action.current;
    action.current = null;
    setDraft(null);
    if (now && now.kind !== "pan") showLive(now.before);
  };

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b || !view) return;
    cancel();
    pinch.current = {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!view || locked) return;
    const at = placeOf(event);
    pointers.current.set(event.pointerId, at);
    event.currentTarget.setPointerCapture(event.pointerId);
    setCursor(null);
    setAnchor(null);
    if (pointers.current.size === 2) return startPinch();
    if (pointers.current.size > 2 || action.current) return;
    if (event.button === 1 || (event.button === 0 && spaceDown.current)) {
      action.current = { kind: "pan", from: at, view };
      return;
    }
    if (event.button === 0 || event.button === 2) begin(cellAt(view, at), event.button === 2);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!view) return;
    const at = placeOf(event);
    if (event.pointerType === "mouse") {
      const cell = cellAt(view, at);
      const inside = isInside(cell, { x: 0, y: 0, width: columns, height: ROWS });
      setHover((now) => (inside ? (now?.x === cell.x && now.y === cell.y ? now : cell) : null));
    }
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, at);
    if (pinch.current) {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const { distance, center, view: start } = pinch.current;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const moved = {
        ...start,
        x: start.x - (middle.x - center.x) / start.pitch,
        y: start.y - (middle.y - center.y) / start.pitch,
      };
      const factor = Math.hypot(a.x - b.x, a.y - b.y) / distance;
      props.onView(zoomAt(moved, factor, middle, area, columns));
      return;
    }
    proceed(at, event.shiftKey);

    // At the edge the picture moves on by itself.
    clearInterval(edgeTimer.current);
    const kind = action.current?.kind;
    const side = at.x < EDGE_PX ? -1 : at.x > area.width - EDGE_PX ? 1 : 0;
    if (!side || !kind || kind === "pan") return;
    edgeTimer.current = setInterval(() => {
      const { view: now, onView, area: size, sketch: current } = latest.current;
      if (!now) return;
      const next = clampView({ ...now, x: now.x + side }, size, widthOf(frameOf(current)));
      if (next.x === now.x) return;
      onView(next);
      requestAnimationFrame(() => proceed(at, false));
    }, 70);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pinch.current) {
      if (!pointers.current.size) pinch.current = null;
      return;
    }
    if (event.type === "pointercancel") cancel();
    else finish();
  };

  /** With the keyboard: arrows move a cursor, space does what a tap does. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (locked || !view || event.ctrlKey || event.metaKey || event.altKey) return;
    const steps: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      if (selection && !anchor) {
        const { x, y } = selection.box;
        const size = event.shiftKey ? 5 : 1;
        const moved = moveSelection(sketch, x + step.x * size, y + step.y * size);
        props.onCommit(moved, sketch);
        return;
      }
      const now = cursor ?? { x: Math.max(0, Math.ceil(view.x)), y: 0 };
      const next = cursor
        ? {
            x: Math.max(0, Math.min(columns - 1, now.x + step.x)),
            y: Math.max(0, Math.min(ROWS - 1, now.y + step.y)),
          }
        : now;
      setCursor(next);
      const seen = { from: view.x + 1, to: view.x + area.width / view.pitch - 2 };
      if (next.x < seen.from || next.x > seen.to)
        props.onView(clampView({ ...view, x: view.x + step.x }, area, columns));
    } else if ((event.key === " " || event.key === "Enter") && cursor) {
      event.preventDefault();
      if (tool === "shape" || tool === "select") {
        if (!anchor) return setAnchor(cursor);
        setAnchor(null);
        begin(anchor, false);
        const now = action.current;
        if (now?.kind === "shape" || now?.kind === "mark") now.to = cursor;
        finish();
        return;
      }
      begin(cursor, false);
      finish();
    }
  };

  const pointed = cursor ?? { x: 0, y: 0 };
  return (
    <>
      <div
        className="canvas"
        data-tool={locked ? "locked" : tool}
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: drawing works with the keyboard
        tabIndex={0}
        aria-label={t.draw.canvas(columns)}
        aria-describedby="canvas-help"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setCursor(null);
          setAnchor(null);
        }}
      >
        <canvas ref={canvas} />
      </div>
      <span id="canvas-help" className="hidden">
        {t.draw.canvasHelp}
      </span>
      <span className="hidden" aria-live="polite">
        {cursor &&
          t.draw.cell(pointed.x + 1, pointed.y + 1, getPixel(picture, pointed.x, pointed.y))}
      </span>
    </>
  );
}
