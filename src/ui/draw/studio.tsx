import {
  ArrowLeft,
  EllipsisVertical,
  Eraser,
  Image,
  Keyboard,
  type LucideIcon,
  Maximize,
  MoveHorizontal,
  PaintBucket,
  Pencil,
  Redo2,
  Shapes,
  Smile,
  SquareDashedMousePointer,
  SquareX,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  type Bitmap,
  blank,
  COLS,
  crop,
  inkBox,
  isEmpty,
  ROWS,
  sameBitmap,
  trim,
  widthOf,
} from "~/core/bitmap";
import type { Speed } from "~/core/message";
import { frameMs } from "~/core/player";
import type { Shape } from "~/core/shapes";
import {
  addFrames,
  back,
  change,
  drop,
  finished,
  forth,
  frameOf,
  newSketch,
  newTimeline,
  record,
  removeSelected,
  type Sketch,
  selectAll,
  selectedPicture,
  setWidth,
  showFrame,
  stamp,
  visible,
} from "~/core/sketch";
import { layoutText } from "~/core/text";
import { mirror, useSession } from "~/device/session";
import { useText } from "~/i18n";
import { type Clip, copyPicture, readClipboard, readTransfer } from "~/platform/clipboard";
import { extras } from "~/platform/draw-text";
import { IMAGE_TYPES, pickFiles } from "~/platform/files";
import { addClipart } from "~/storage/library";
import { ClipartPicker } from "../cliparts/clipart-picker";
import { Button, IconButton, ToolButton } from "../parts/button";
import { Dialog } from "../parts/dialog";
import { Menu } from "../parts/menu";
import { tell } from "../parts/toast";
import { CanvasView, type Tool } from "./canvas-view";
import { FramesBar } from "./frames-bar";
import { ImageDialog } from "./image-dialog";
import { Overview } from "./overview";
import { type Clipboard, ToolOptions } from "./tool-options";
import { type Area, clampView, firstView, reveal, type View, zoomAt } from "./view";
import "./studio.css";

const TOOLS: { tool: Tool; icon: LucideIcon; key: string }[] = [
  { tool: "pencil", icon: Pencil, key: "P" },
  { tool: "eraser", icon: Eraser, key: "E" },
  { tool: "shape", icon: Shapes, key: "S" },
  { tool: "fill", icon: PaintBucket, key: "F" },
  { tool: "select", icon: SquareDashedMousePointer, key: "A" },
  { tool: "text", icon: Type, key: "T" },
];

const OPEN_LAYER = "dialog[open], [popover]:popover-open";

interface Props {
  title: string;
  /** Extra controls next to the title. */
  heading?: ReactNode;
  frames: readonly Bitmap[];
  /** Frames of an animation are always as wide as the display. */
  animated: boolean;
  /** Marks the pages of the display in wide pictures. */
  pages: boolean;
  speed: Speed;
  onChange: (frames: readonly Bitmap[]) => void;
  onClose: () => void;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type !== "range";
}

/** The pixel editor. Every change is reported right away, so there is nothing to save. */
export function Studio(props: Props) {
  const { title, heading, animated, pages, speed, onChange, onClose } = props;
  const t = useText();
  const [timeline, setTimeline] = useState(() => newTimeline(newSketch(props.frames)));
  const [tool, setTool] = useState<Tool>("pencil");
  const [brush, setBrush] = useState(1);
  const [shape, setShape] = useState<Shape>("rectangle");
  const [filled, setFilled] = useState(false);
  const [area, setArea] = useState<Area>({ width: 0, height: 0 });
  const [view, setView] = useState<View | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [image, setImage] = useState<Blob | null>(null);
  const [open, setOpen] = useState<"cliparts" | "width" | "keys" | null>(null);
  const textBase = useRef<Sketch | null>(null);
  const reported = useRef(props.frames);
  const report = useRef(onChange);
  report.current = onChange;

  const sketch = timeline.now;
  const frame = frameOf(sketch);
  const columns = widthOf(frame);
  const touch = matchMedia("(pointer: coarse)").matches;

  const commit = (next: Sketch, before = sketch) => {
    setPlaying(false);
    setTimeline((now) => record(now, next, before));
  };
  const showLive = (next: Sketch) => setTimeline((now) => ({ ...now, now: next }));

  useEffect(() => {
    const frames = finished(sketch);
    const before = reported.current;
    const same =
      frames.length === before.length && frames.every((entry, i) => sameBitmap(entry, before[i]!));
    if (same) return;
    reported.current = frames;
    report.current(frames);
  }, [sketch]);

  // The first size decides about the zoom, later ones only keep the picture visible.
  useEffect(() => {
    if (!area.width) return;
    setView((now) => (now ? clampView(now, area, columns) : firstView(area, columns, touch)));
  }, [area, columns, touch]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () =>
        setTimeline((now) => ({
          ...now,
          now: showFrame(now.now, (now.now.at + 1) % now.now.frames.length),
        })),
      frameMs(speed),
    );
    return () => clearInterval(timer);
  }, [playing, speed]);

  const center = () => {
    if (!view) return { x: 0, y: 0 };
    return { x: view.x + area.width / view.pitch / 2, y: ROWS / 2 };
  };
  /** Puts a picture into the middle of what is visible. */
  const place = (picture: Bitmap, base = sketch): Sketch => {
    const { x, y } = center();
    const from = { x: x - widthOf(picture) / 2, y: y - picture.height / 2 };
    return stamp(base, picture, from, animated);
  };
  const insert = (picture: Bitmap) => {
    const next = place(picture);
    commit(next);
    setTool("select");
    if (view && next.selection)
      setView(reveal(view, next.selection.box, area, widthOf(frameOf(next))));
  };

  const take = (clip: Clip | null) => {
    if (clip?.kind === "picture") insert(clip.picture);
    else if (clip?.kind === "image") setImage(clip.file);
    else if (clip?.kind === "text" && clip.text.trim()) {
      const source = {
        text: clip.text.trim().replace(/\s+/g, " ").slice(0, 200),
        inlays: [],
        font: "bold" as const,
        twoLines: false,
      };
      insert(layoutText(source, false, extras).pages[0]!);
    } else if (clip?.kind === "package") {
      const [clipart] = clip.content.cliparts;
      const content = clip.content.badges[0]?.messages[0]?.content;
      const picture =
        clipart?.picture ??
        (content?.kind === "drawing"
          ? content.picture
          : content?.kind === "frames"
            ? content.frames[0]
            : undefined);
      if (picture) insert(picture);
      else tell(t.nothingToPaste);
    } else tell(t.nothingToPaste);
  };

  const clipboard: Clipboard = {
    copy: () => {
      const picture = selectedPicture(sketch) ?? visible(sketch);
      if (isEmpty(picture)) return tell(t.draw.nothingToCopy);
      void copyPicture(picture);
      tell(t.draw.copied);
    },
    cut: () => {
      if (!sketch.selection) return;
      void copyPicture(selectedPicture(sketch)!);
      commit(removeSelected(sketch));
    },
    paste: () => void readClipboard().then(take),
    duplicate: () => {
      const picture = selectedPicture(sketch);
      const box = sketch.selection?.box;
      if (!picture || !box) return;
      const dropped = drop(sketch);
      const space = widthOf(frameOf(dropped)) - box.x - 2 * box.width;
      const at = space >= 1 ? box.x + box.width + 1 : box.x + 2;
      commit(stamp(dropped, picture, { x: at, y: box.y }, animated));
    },
    remove: () => commit(removeSelected(sketch)),
    selectAll: () => {
      setTool("select");
      commit(selectAll(sketch));
    },
    saveClipart: () => {
      const picture = trim(selectedPicture(sketch) ?? visible(sketch));
      if (!widthOf(picture)) return tell(t.draw.nothingToCopy);
      addClipart({ name: "", picture });
      tell(t.draw.clipartSaved);
    },
  };

  const pickTool = (next: Tool) => {
    setPlaying(false);
    if (tool === "text" && next !== "text") textBase.current = null;
    if (next === "text") textBase.current = drop(sketch);
    // Marks and floating pixels belong to the selection tool.
    if (next !== "select" && sketch.selection) commit(drop(sketch));
    setTool(next);
  };
  const showText = (picture: Bitmap | null) => {
    const base = textBase.current;
    if (!base) return;
    const next = picture ? place(picture, base) : base;
    showLive(next);
    if (view && next.selection)
      setView(reveal(view, next.selection.box, area, widthOf(frameOf(next))));
  };
  const finishText = () => {
    const base = textBase.current;
    textBase.current = null;
    if (base) commit(sketch, base);
    setTool("select");
  };

  const zoom = (factor: number) => {
    if (!view) return;
    const at = { x: area.width / 2, y: area.height / 2 };
    setView(zoomAt(view, factor, at, area, columns));
  };
  const undoStep = () => {
    setPlaying(false);
    setTimeline(back);
  };
  const redoStep = () => {
    setPlaying(false);
    setTimeline(forth);
  };

  const keys = useRef<(event: KeyboardEvent) => void>(undefined);
  keys.current = (event) => {
    if (document.querySelector(OPEN_LAYER) || isTyping(event.target)) return;
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    const run = (work: () => void) => {
      event.preventDefault();
      work();
    };
    if (command) {
      if (key === "z") run(event.shiftKey ? redoStep : undoStep);
      else if (key === "y") run(redoStep);
      else if (key === "a") run(clipboard.selectAll);
      else if (key === "d") run(clipboard.duplicate);
      return;
    }
    if (event.altKey) return;
    const wanted = TOOLS.find(({ key: letter }) => letter.toLowerCase() === key);
    if (wanted) run(() => pickTool(wanted.tool));
    else if (key === "c") run(() => setOpen("cliparts"));
    else if (key === "delete" || key === "backspace") run(clipboard.remove);
    else if (key === "escape") run(() => commit(drop(sketch)));
    else if (key === "+" || key === "=") run(() => zoom(1.25));
    else if (key === "-") run(() => zoom(0.8));
    else if (key === "0") run(() => setView(firstView(area, columns, touch)));
    else if (key === "[" || key === "]")
      run(() => setBrush((size) => Math.max(1, Math.min(3, size + (key === "[" ? -1 : 1)))));
    else if (key === "i") run(() => commit(change(sketch, invertPicture)));
    else if (key === "?") run(() => setOpen("keys"));
    else if (animated && (key === "," || key === "."))
      run(() => commit(showFrame(sketch, sketch.at + (key === "," ? -1 : 1))));
  };
  const transfers = useRef<(event: ClipboardEvent | DragEvent) => void>(undefined);
  transfers.current = (event) => {
    if (document.querySelector(OPEN_LAYER) || isTyping(event.target)) return;
    if (event.type === "dragover") return event.preventDefault();
    event.preventDefault();
    if (event.type === "copy") clipboard.copy();
    else if (event.type === "cut") clipboard.cut();
    else
      take(
        readTransfer(event instanceof ClipboardEvent ? event.clipboardData : event.dataTransfer),
      );
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current?.(event);
    const onTransfer = (event: Event) => transfers.current?.(event as ClipboardEvent | DragEvent);
    addEventListener("keydown", onKey);
    const names = ["copy", "cut", "paste", "drop", "dragover"];
    for (const name of names) addEventListener(name, onTransfer);
    return () => {
      removeEventListener("keydown", onKey);
      for (const name of names) removeEventListener(name, onTransfer);
    };
  }, []);

  const picture = useMemo(() => visible(sketch), [sketch]);
  const mirroring = useSession((session) => session.mirroring);
  const page = Math.floor(Math.max(0, center().x) / COLS) * COLS;
  useEffect(() => {
    if (mirroring) void mirror(crop(picture, { x: page, y: 0, width: COLS, height: ROWS }).columns);
  }, [mirroring, picture, page]);
  const zoomed = !!view && area.width / view.pitch < columns;
  const before = animated && ghost && !playing ? sketch.frames[sketch.at - 1] : undefined;

  return (
    <div className="studio" data-animated={animated || undefined}>
      <header className="studio__head on-band">
        <IconButton icon={ArrowLeft} label={t.back} onClick={onClose} />
        <div className="studio__title">
          <h1 className={heading ? "hidden" : undefined}>{title}</h1>
          {heading}
        </div>
        {!animated && (
          <button
            type="button"
            className="button studio__size numbers"
            title={t.draw.width}
            onClick={() => setOpen("width")}
          >
            <MoveHorizontal />
            {columns} × {ROWS}
          </button>
        )}
        <IconButton
          icon={Undo2}
          label={t.undo}
          keys="Ctrl+Z"
          disabled={!timeline.past.length}
          onClick={undoStep}
        />
        <IconButton
          icon={Redo2}
          label={t.redo}
          keys="Ctrl+Y"
          disabled={!timeline.future.length}
          onClick={redoStep}
        />
        <Menu
          icon={EllipsisVertical}
          label={t.more}
          items={[
            {
              label: t.drawing.image,
              icon: Image,
              onSelect: async () => {
                const [file] = await pickFiles(IMAGE_TYPES);
                if (file) setImage(file);
              },
            },
            { label: t.draw.saveClipart, icon: Smile, onSelect: clipboard.saveClipart },
            {
              label: t.draw.clear,
              icon: SquareX,
              disabled: isEmpty(picture),
              onSelect: () =>
                commit(change(drop(sketch), (now) => blank(widthOf(now), now.height))),
            },
            {
              label: t.draw.keys,
              icon: Keyboard,
              keys: "?",
              apart: true,
              onSelect: () => setOpen("keys"),
            },
          ]}
        />
      </header>

      <div className="studio__tools" role="toolbar" aria-label={t.draw.tools}>
        {TOOLS.map(({ tool: id, icon, key }) => (
          <ToolButton
            key={id}
            icon={icon}
            label={t.draw.toolNames[id]}
            keys={key}
            aria-pressed={id === tool}
            onClick={() => pickTool(id)}
          />
        ))}
        <ToolButton
          icon={Smile}
          label={t.draw.clipart}
          hint={t.text.insert}
          keys="C"
          onClick={() => setOpen("cliparts")}
        />
      </div>

      <div className="studio__board">
        {zoomed && view && <Overview picture={picture} view={view} area={area} onView={setView} />}
        <div className="studio__canvas">
          <CanvasView
            sketch={sketch}
            tool={tool}
            brush={brush}
            shape={shape}
            filled={filled}
            ghost={before}
            locked={playing}
            pages={pages}
            view={view}
            area={area}
            onView={setView}
            onArea={setArea}
            onLive={showLive}
            onCommit={commit}
          />
        </div>
        <div className="studio__zoom">
          <IconButton icon={ZoomOut} label={t.draw.zoomOut} keys="-" onClick={() => zoom(0.8)} />
          <IconButton
            icon={Maximize}
            label={t.draw.zoomFit}
            keys="0"
            onClick={() => setView(firstView(area, columns, false))}
          />
          <IconButton icon={ZoomIn} label={t.draw.zoomIn} keys="+" onClick={() => zoom(1.25)} />
        </div>
      </div>

      {animated && (
        <FramesBar
          sketch={sketch}
          playing={playing}
          ghost={ghost}
          onPlay={setPlaying}
          onGhost={setGhost}
          onCommit={commit}
          onCopy={() => void copyPicture(visible(sketch)).then(() => tell(t.draw.copied))}
          onPaste={clipboard.paste}
        />
      )}

      <div className="studio__options">
        <ToolOptions
          tool={tool}
          sketch={sketch}
          brush={brush}
          shape={shape}
          filled={filled}
          fixedWidth={animated}
          clipboard={clipboard}
          onBrush={setBrush}
          onShape={setShape}
          onFilled={setFilled}
          onCommit={commit}
          onText={showText}
          onTextDone={finishText}
        />
      </div>

      {open === "cliparts" && (
        <ClipartPicker
          onClose={() => setOpen(null)}
          onPick={({ picture: clipart }) => {
            setOpen(null);
            insert(clipart);
          }}
        />
      )}
      {open === "width" && (
        <WidthDialog
          sketch={sketch}
          onClose={() => setOpen(null)}
          onDone={(next) => {
            setOpen(null);
            commit(next);
          }}
        />
      )}
      {open === "keys" && <KeysDialog animated={animated} onClose={() => setOpen(null)} />}
      {image && (
        <ImageDialog
          file={image}
          frames={animated ? "allowed" : undefined}
          onClose={() => setImage(null)}
          onDone={(pictures, duration) => {
            setImage(null);
            if (duration) commit(addFrames(sketch, pictures));
            else insert(pictures[0]!);
          }}
        />
      )}
    </div>
  );
}

const invertPicture = ({ columns, height }: Bitmap): Bitmap => ({
  height,
  columns: columns.map((column) => ~column & ((1 << height) - 1)),
});

function WidthDialog({
  sketch,
  onDone,
  onClose,
}: {
  sketch: Sketch;
  onDone: (sketch: Sketch) => void;
  onClose: () => void;
}) {
  const t = useText();
  const frame = frameOf(sketch);
  const [width, setValue] = useState(String(widthOf(frame)));
  const ink = inkBox(visible(sketch));
  const wanted = Number.parseInt(width, 10);
  const valid = wanted >= 1 && wanted <= 2048;
  return (
    <Dialog title={t.draw.width} onClose={onClose}>
      <form
        className="section"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onDone(setWidth(sketch, wanted));
        }}
      >
        <p>{t.draw.widthHint}</p>
        <input
          type="number"
          className="input"
          aria-label={t.draw.width}
          value={width}
          min={1}
          max={2048}
          onChange={(event) => setValue(event.target.value)}
        />
        <div className="buttons">
          <Button onClick={() => setValue("44")}>{t.draw.onePage}</Button>
          {ink && (
            <Button onClick={() => setValue(String(ink.x + ink.width))}>{t.draw.fitInk}</Button>
          )}
        </div>
        <div className="dialog__actions">
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button type="submit" look="primary" disabled={!valid}>
            {t.done}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function KeysDialog({ animated, onClose }: { animated: boolean; onClose: () => void }) {
  const t = useText();
  const rows = [
    ...TOOLS.map(({ tool, key }) => [key, t.draw.toolNames[tool]]),
    ["C", t.text.insert],
    ["Ctrl+Z", t.undo],
    ["Ctrl+Y", t.redo],
    ["Ctrl+C", t.copy],
    ["Ctrl+X", t.cut],
    ["Ctrl+V", t.paste],
    ["Ctrl+D", t.duplicate],
    ["Ctrl+A", t.draw.selectAll],
    [t.draw.deleteKey, t.delete],
    ["I", t.draw.invert],
    ["[  ]", t.draw.brush],
    [t.draw.arrowKeys, t.draw.arrowKeysDo],
    [t.draw.shiftKey, t.draw.shiftKeyDoes],
    [t.draw.rightButton, t.draw.rightButtonDoes],
    ["+  -  0", t.draw.zoom],
    [t.draw.spaceKey, t.draw.pan],
    ...(animated ? [[",  .", t.draw.switchFrame]] : []),
  ];
  return (
    <Dialog title={t.draw.keys} onClose={onClose}>
      <dl className="keys">
        {rows.map(([key, text]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
