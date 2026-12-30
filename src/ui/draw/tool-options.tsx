import {
  BoxSelect,
  CaretsToAxisDashedHorizontal,
  CaretsToAxisDashedVertical,
  Check,
  Circle,
  ClipboardPaste,
  Contrast,
  Copy,
  CopyPlus,
  Diamond,
  FoldHorizontal,
  Heart,
  Layers2,
  type LucideIcon,
  PaintBucket,
  RotateCw,
  Scissors,
  Slash,
  SmilePlus,
  Square,
  Star,
  Trash2,
  Triangle,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from "react";
import { type Bitmap, flip, invert, mirror, rotate, trimSides, widthOf } from "~/core/bitmap";
import { FONTS, type FontId } from "~/core/fonts";
import type { Shape } from "~/core/shapes";
import { change, cutColumns, type Sketch, setSolid } from "~/core/sketch";
import { layoutText } from "~/core/text";
import { useText } from "~/i18n";
import { extras } from "~/platform/draw-text";
import { Button, ToolButton } from "../parts/button";
import { Pixels } from "../parts/pixels";
import type { Tool } from "./canvas-view";

const brushIcon = (size: number) => {
  const side = 6 * size;
  return () => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect
        x={12 - side / 2}
        y={12 - side / 2}
        width={side}
        height={side}
        rx={size}
        fill="currentColor"
      />
    </svg>
  );
};
const BRUSHES = [1, 2, 3].map(brushIcon);

const SHAPES: { shape: Shape; icon: LucideIcon }[] = [
  { shape: "line", icon: Slash },
  { shape: "rectangle", icon: Square },
  { shape: "ellipse", icon: Circle },
  { shape: "triangle", icon: Triangle },
  { shape: "diamond", icon: Diamond },
  { shape: "heart", icon: Heart },
  { shape: "star", icon: Star },
];

export interface Clipboard {
  cut: () => void;
  copy: () => void;
  paste: () => void;
  duplicate: () => void;
  remove: () => void;
  selectAll: () => void;
  saveClipart: () => void;
}

interface Props {
  tool: Tool;
  sketch: Sketch;
  brush: number;
  shape: Shape;
  filled: boolean;
  fixedWidth: boolean;
  clipboard: Clipboard;
  onBrush: (size: number) => void;
  onShape: (shape: Shape) => void;
  onFilled: (filled: boolean) => void;
  onCommit: (sketch: Sketch) => void;
  /** Shows the text on the picture while it is typed. */
  onText: (picture: Bitmap | null) => void;
  onTextDone: () => void;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="options__group" aria-label={label}>
      {children}
    </fieldset>
  );
}

function Grid({ columns, children }: { columns: number; children: ReactNode }) {
  return (
    <div className="options__grid" style={{ "--columns": columns } as CSSProperties}>
      {children}
    </div>
  );
}

function TextTool({ onText, onTextDone }: Pick<Props, "onText" | "onTextDone">) {
  const t = useText();
  const [font, setFont] = useState<FontId>("bold");
  const field = useRef<HTMLInputElement>(null);
  const samples = useMemo(
    () =>
      FONTS.map((id) => ({
        id,
        picture: trimSides(
          layoutText({ text: "Aa", inlays: [], font: id, twoLines: false }, false).pages[0]!,
        ),
      })),
    [],
  );
  const show = (text: string, id: FontId) => {
    const source = { text, inlays: [], font: id, twoLines: false };
    const picture = trimSides(layoutText(source, false, extras).pages[0]!);
    onText(widthOf(picture) ? picture : null);
  };
  return (
    <form
      className="options__text"
      onSubmit={(event) => {
        event.preventDefault();
        onTextDone();
      }}
    >
      <input
        ref={field}
        className="input"
        aria-label={t.text.label}
        placeholder={t.text.placeholder}
        maxLength={200}
        enterKeyHint="done"
        // biome-ignore lint/a11y/noAutofocus: the tool is about typing
        autoFocus
        onChange={(event) => show(event.target.value, font)}
      />
      <Button type="submit" look="primary" icon={Check}>
        {t.done}
      </Button>
      <Group label={t.text.font}>
        {samples.map(({ id, picture }) => (
          <button
            key={id}
            type="button"
            className="tool"
            aria-pressed={id === font}
            onClick={() => {
              setFont(id);
              show(field.current!.value, id);
            }}
          >
            <Pixels picture={picture} size="0.125rem" />
            <span>{t.text.fonts[id]}</span>
          </button>
        ))}
      </Group>
    </form>
  );
}

/** What can be set or done with the current tool. */
export function ToolOptions(props: Props) {
  const { tool, sketch, brush, shape, filled, fixedWidth, clipboard, onCommit } = props;
  const t = useText();
  const { selection } = sketch;

  if (tool === "text") return <TextTool onText={props.onText} onTextDone={props.onTextDone} />;

  if (tool === "pencil" || tool === "eraser")
    return (
      <>
        <Group label={t.draw.brush}>
          {[1, 2, 3].map((size) => (
            <ToolButton
              key={size}
              icon={BRUSHES[size - 1]!}
              label={`${size} × ${size}`}
              hint={t.draw.brushSize(size)}
              aria-pressed={size === brush}
              onClick={() => props.onBrush(size)}
            />
          ))}
        </Group>
        <p className="options__hint">{tool === "pencil" ? t.draw.pencilHint : t.draw.eraserHint}</p>
      </>
    );

  if (tool === "fill") return <p className="options__hint">{t.draw.fillHint}</p>;

  if (tool === "shape")
    return (
      <Grid columns={4}>
        <Group label={t.draw.shape}>
          {SHAPES.map(({ shape: id, icon }) => (
            <ToolButton
              key={id}
              icon={icon}
              label={t.draw.shapes[id]}
              aria-pressed={id === shape}
              onClick={() => props.onShape(id)}
            />
          ))}
        </Group>
        <Group label={t.draw.filled}>
          <ToolButton
            icon={PaintBucket}
            label={t.draw.filled}
            aria-pressed={filled}
            disabled={shape === "line"}
            onClick={() => props.onFilled(!filled)}
          />
        </Group>
      </Grid>
    );

  const edits: [string, LucideIcon, (picture: Bitmap) => Bitmap, string?, boolean?][] = [
    [t.draw.mirror, CaretsToAxisDashedVertical, mirror],
    [t.draw.flip, CaretsToAxisDashedHorizontal, flip, t.draw.flipHint],
    [t.draw.rotate, RotateCw, rotate, undefined, !selection || selection.box.width > 16],
    [t.draw.invert, Contrast, invert],
  ];
  return (
    <Grid columns={6}>
      <Group label={t.draw.clipboard}>
        <ToolButton
          icon={Scissors}
          label={t.draw.actions.cut}
          hint={t.cut}
          keys="Ctrl+X"
          disabled={!selection}
          onClick={clipboard.cut}
        />
        <ToolButton
          icon={Copy}
          label={t.draw.actions.copy}
          hint={t.copy}
          keys="Ctrl+C"
          onClick={clipboard.copy}
        />
        <ToolButton
          icon={ClipboardPaste}
          label={t.draw.actions.paste}
          hint={t.paste}
          keys="Ctrl+V"
          onClick={clipboard.paste}
        />
        <ToolButton
          icon={CopyPlus}
          label={t.draw.actions.duplicate}
          hint={t.duplicate}
          keys="Ctrl+D"
          disabled={!selection}
          onClick={clipboard.duplicate}
        />
        <ToolButton
          icon={Trash2}
          label={t.draw.actions.delete}
          hint={t.delete}
          keys={t.draw.deleteKey}
          disabled={!selection}
          onClick={clipboard.remove}
        />
        {selection?.floating ? (
          <ToolButton
            icon={Layers2}
            label={t.draw.solid}
            hint={t.draw.solidHint}
            aria-pressed={selection.solid}
            onClick={() => onCommit(setSolid(sketch, !selection.solid))}
          />
        ) : (
          <ToolButton
            icon={BoxSelect}
            label={t.draw.selectAll}
            keys="Ctrl+A"
            onClick={clipboard.selectAll}
          />
        )}
      </Group>
      <Group label={selection ? t.draw.selection : t.draw.wholePicture}>
        {edits.map(([label, icon, edit, hint, disabled]) => (
          <ToolButton
            key={label}
            icon={icon}
            label={label}
            hint={hint}
            disabled={disabled}
            onClick={() => onCommit(change(sketch, edit))}
          />
        ))}
        {!fixedWidth && (
          <ToolButton
            icon={FoldHorizontal}
            label={t.draw.shorten}
            hint={t.draw.shortenHint}
            disabled={!selection}
            onClick={() => onCommit(cutColumns(sketch))}
          />
        )}
        <ToolButton
          icon={SmilePlus}
          label={t.draw.asClipart}
          hint={t.draw.saveClipart}
          onClick={clipboard.saveClipart}
        />
      </Group>
    </Grid>
  );
}
