import { Grid3x3, SmilePlus, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { trimSides, widthOf } from "~/core/bitmap";
import { FONTS, type FontId } from "~/core/fonts";
import {
  type Content,
  isPaged,
  layoutMessage,
  type Message,
  type TextContent,
} from "~/core/message";
import { layoutText } from "~/core/text";
import { useText } from "~/i18n";
import { extras } from "~/platform/draw-text";
import { ClipartPicker } from "../cliparts/clipart-picker";
import { ImageDialog } from "../draw/image-dialog";
import { Button } from "../parts/button";
import { Note, Toggle } from "../parts/controls";
import { Pixels } from "../parts/pixels";
import { missingOf } from "../preview";
import { RichText, type RichTextHandle } from "./rich-text";

interface Props {
  message: Message;
  content: TextContent;
  onChange: (change: Partial<Message>, topic?: string) => void;
  /** Opens the editor with the text as a picture. */
  onDraw: (content: Content) => void;
}

function FontChoice({ value, onChange }: { value: FontId; onChange: (font: FontId) => void }) {
  const t = useText();
  const samples = useMemo(
    () =>
      FONTS.map((font) => {
        const source = { text: "Aa", inlays: [], font, twoLines: false };
        return { font, picture: trimSides(layoutText(source, false).pages[0]!) };
      }),
    [],
  );
  return (
    <fieldset className="fonts" aria-label={t.text.font}>
      {samples.map(({ font, picture }) => (
        <label key={font}>
          <input
            type="radio"
            name="font"
            checked={font === value}
            onChange={() => onChange(font)}
          />
          <Pixels picture={picture} size="0.125rem" />
          {t.text.fonts[font]}
        </label>
      ))}
    </fieldset>
  );
}

export function TextPanel({ message, content, onChange, onDraw }: Props) {
  const t = useText();
  const field = useRef<RichTextHandle>(null);
  const [picking, setPicking] = useState(false);
  const [image, setImage] = useState<Blob | null>(null);
  const missing = useMemo(() => missingOf(message), [message]);
  const change = (next: Partial<TextContent>, topic?: string) =>
    onChange({ content: { ...content, ...next } }, topic);

  const toDrawing = () => {
    const { pages } = layoutMessage({ ...message, invert: false }, extras);
    const single = pages.length === 1 ? pages[0]! : undefined;
    onDraw(
      single && (widthOf(single) || !isPaged(message.mode))
        ? { kind: "drawing", picture: single }
        : { kind: "frames", frames: pages },
    );
  };

  return (
    <>
      <div className="text-field">
        <RichText
          ref={field}
          text={content.text}
          inlays={content.inlays}
          label={t.text.label}
          placeholder={t.text.placeholder}
          onChange={(value) => change(value, "text")}
          onImage={setImage}
        />
        <div className="text-field__bar">
          <Button look="plain" icon={SmilePlus} onClick={() => setPicking(true)}>
            {t.text.insert}
          </Button>
          <Button look="plain" icon={Grid3x3} disabled={!content.text.trim()} onClick={toDrawing}>
            {t.text.toDrawing}
          </Button>
        </div>
      </div>
      {isPaged(message.mode) && <p className="hint">{t.text.pageHint}</p>}
      {missing.length > 0 && (
        <Note icon={TriangleAlert} tone="warn">
          {t.text.missing(missing.join(" "))}
        </Note>
      )}
      {!content.twoLines && (
        <FontChoice value={content.font} onChange={(font) => change({ font })} />
      )}
      <Toggle
        label={t.text.lines}
        hint={t.text.linesHint}
        checked={content.twoLines}
        onChange={(twoLines) => change({ twoLines })}
      />
      {picking && (
        <ClipartPicker
          onClose={() => setPicking(false)}
          onPick={({ picture }) => {
            setPicking(false);
            // The dialog gives the focus back first.
            requestAnimationFrame(() => field.current?.insertPicture(picture));
          }}
        />
      )}
      {image && (
        <ImageDialog
          file={image}
          onClose={() => setImage(null)}
          onDone={([picture]) => {
            setImage(null);
            requestAnimationFrame(() => field.current?.insertPicture(picture!));
          }}
        />
      )}
    </>
  );
}
