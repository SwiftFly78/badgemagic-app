import { Film, Image, Pencil, Shapes } from "lucide-react";
import { useMemo, useState } from "react";
import { animationPresets, type Preset } from "~/core/animations";
import { type Bitmap, blank, isEmpty } from "~/core/bitmap";
import type { DrawingContent, FramesContent, Message } from "~/core/message";
import { speedFor } from "~/core/player";
import { useText } from "~/i18n";
import { IMAGE_TYPES, pickFiles } from "~/platform/files";
import { newMessage } from "~/storage/library";
import { ClipartPicker } from "../cliparts/clipart-picker";
import { ImageDialog } from "../draw/image-dialog";
import { Button } from "../parts/button";
import { LedDisplay } from "../parts/led-display";
import { previewOf } from "../preview";
import { go } from "../route";

interface Props<T> {
  badgeId: string;
  message: Message;
  content: T;
  onChange: (change: Partial<Message>, topic?: string) => void;
}

function useImage(
  accepted: "allowed" | "only",
  onDone: (frames: Bitmap[], duration: number) => void,
) {
  const [file, setFile] = useState<Blob | null>(null);
  return {
    pick: async () => {
      const [chosen] = await pickFiles(IMAGE_TYPES);
      if (chosen) setFile(chosen);
    },
    dialog: file && (
      <ImageDialog
        file={file}
        frames={accepted}
        onClose={() => setFile(null)}
        onDone={(frames, duration) => {
          setFile(null);
          onDone(frames, duration);
        }}
      />
    ),
  };
}

export function DrawingPanel({ badgeId, message, content, onChange }: Props<DrawingContent>) {
  const t = useText();
  const [picking, setPicking] = useState(false);
  const empty = isEmpty(content.picture);
  const still = useMemo(
    () => [previewOf(newMessage({ content, mode: "fixed", invert: message.invert }))],
    [content, message.invert],
  );
  const draw = () => go({ page: "draw", id: badgeId, messageId: message.id });
  const image = useImage("allowed", (frames, duration) =>
    onChange(
      duration
        ? { content: { kind: "frames", frames }, mode: "animation", speed: speedFor(duration) }
        : { content: { kind: "drawing", picture: frames[0]! } },
    ),
  );
  return (
    <>
      <button type="button" className="sketch case" aria-label={t.drawing.edit} onClick={draw}>
        <LedDisplay messages={still} playing={false} />
      </button>
      {empty && <p className="hint">{t.drawing.empty}</p>}
      <div className="buttons">
        <Button look="primary" icon={Pencil} onClick={draw}>
          {empty ? t.drawing.start : t.drawing.edit}
        </Button>
        <Button icon={Shapes} onClick={() => setPicking(true)}>
          {t.drawing.clipart}
        </Button>
        <Button icon={Image} onClick={image.pick}>
          {t.drawing.image}
        </Button>
      </div>
      {picking && (
        <ClipartPicker
          onClose={() => setPicking(false)}
          onPick={({ picture }) => {
            setPicking(false);
            onChange({ content: { kind: "drawing", picture } });
          }}
        />
      )}
      {image.dialog}
    </>
  );
}

function PresetTile({
  preset,
  active,
  onPick,
}: {
  preset: Preset;
  active: boolean;
  onPick: () => void;
}) {
  const t = useText();
  const [hovered, setHovered] = useState(false);
  const messages = useMemo(
    () => [
      previewOf(
        newMessage({
          content: { kind: "frames", frames: preset.frames },
          mode: "animation",
          speed: preset.speed,
        }),
      ),
    ],
    [preset],
  );
  return (
    <button
      type="button"
      className="preset"
      aria-pressed={active}
      onClick={onPick}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <span className="case">
        <LedDisplay messages={messages} playing={hovered} />
      </span>
      {t.animation.names[preset.id]}
    </button>
  );
}

export function AnimationPanel({ badgeId, message, content, onChange }: Props<FramesContent>) {
  const t = useText();
  const { frames } = content;
  const presets = animationPresets();
  const current = presets.find((preset) => preset.frames === frames);
  const empty = frames.every(isEmpty);
  const draw = () => go({ page: "draw", id: badgeId, messageId: message.id });
  const image = useImage("only", (pictures, duration) =>
    onChange({
      content: { kind: "frames", frames: pictures },
      mode: "animation",
      ...(duration && { speed: speedFor(duration) }),
    }),
  );
  return (
    <>
      <div className="buttons">
        <Button look={empty ? "primary" : "soft"} icon={Pencil} onClick={draw}>
          {empty ? t.animation.start : t.animation.edit}
        </Button>
        <Button icon={Film} onClick={image.pick}>
          {t.animation.gif}
        </Button>
        {!empty && <span className="hint">{t.animation.frames(frames.length)}</span>}
      </div>
      <h2 className="subhead">{t.animation.presets}</h2>
      <div className="presets">
        {presets.map((preset) => (
          <PresetTile
            key={preset.id}
            preset={preset}
            active={preset === current}
            onPick={() =>
              onChange({
                content: { kind: "frames", frames: preset.frames },
                mode: "animation",
                speed: preset.speed,
              })
            }
          />
        ))}
      </div>
      {image.dialog}
    </>
  );
}

export const EMPTY_FRAMES: FramesContent = { kind: "frames", frames: [blank(44)] };
export const EMPTY_DRAWING: DrawingContent = { kind: "drawing", picture: blank(44) };
