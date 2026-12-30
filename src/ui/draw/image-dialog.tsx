import { CircleAlert, ImageOff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { type Bitmap, COLS, isEmpty, widthOf } from "~/core/bitmap";
import { type Conversion, convert, looksInverted, toGray } from "~/core/image";
import { speedFor } from "~/core/player";
import { percent, useText } from "~/i18n";
import { type Picture, readPicture } from "~/platform/pictures";
import { newMessage } from "~/storage/library";
import { Button } from "../parts/button";
import { Choice, Note, Slider, Toggle } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { LedDisplay } from "../parts/led-display";
import { previewOf } from "../preview";

interface Props {
  file: Blob;
  /** Whether the result may be an animation or has to fit into one. */
  frames?: "allowed" | "only";
  /** The duration of one frame is 0 for still pictures. */
  onDone: (frames: Bitmap[], duration: number) => void;
  onClose: () => void;
}

const MAX_FRAMES = 144;

export function ImageDialog({ file, frames, onDone, onClose }: Props) {
  const t = useText();
  const [picture, setPicture] = useState<Picture | "failed" | null>(null);
  const [size, setSize] = useState<Conversion["size"]>("fit");
  const [position, setPosition] = useState(50);
  const [brightness, setBrightness] = useState(0);
  const [inverted, setInverted] = useState(false);
  const [dither, setDither] = useState(false);
  const [moving, setMoving] = useState(true);

  useEffect(() => {
    let current = true;
    readPicture(file).then(
      (read) => {
        if (!current) return;
        setInverted(looksInverted(read.frames[0]!));
        setPicture(read);
      },
      () => current && setPicture("failed"),
    );
    return () => {
      current = false;
    };
  }, [file]);

  const read = picture === "failed" ? null : picture;
  const count = read?.frames.length ?? 0;
  const animated = !!frames && moving && count > 1;
  const framed = animated || frames === "only";
  const grays = useMemo(
    () =>
      read?.frames.slice(0, animated ? MAX_FRAMES : 1).map((frame) => toGray(frame, inverted)) ??
      [],
    [read, animated, inverted],
  );
  const pictures = useMemo(
    () =>
      grays.length
        ? convert(grays, {
            size,
            position: position / 100,
            brightness: brightness / 100,
            dither,
            framed,
          })
        : [],
    [grays, size, position, brightness, dither, framed],
  );
  const preview = useMemo(() => {
    const [first] = pictures;
    if (!first) return [];
    const wide = widthOf(first) > COLS;
    return [
      previewOf(
        newMessage(
          animated
            ? {
                content: { kind: "frames", frames: pictures },
                mode: "animation",
                speed: speedFor(read!.duration),
              }
            : {
                content: { kind: "drawing", picture: first },
                mode: wide ? "left" : "fixed",
              },
        ),
      ),
    ];
  }, [pictures, animated, read]);
  const empty = !!pictures.length && pictures.every(isEmpty);

  if (picture === "failed")
    return (
      <Dialog title={t.image.title} onClose={onClose}>
        <Note icon={ImageOff} tone="danger">
          <p>{t.image.failed}</p>
        </Note>
        <div className="dialog__actions">
          <Button onClick={onClose}>{t.close}</Button>
        </div>
      </Dialog>
    );

  return (
    <Dialog title={t.image.title} onClose={onClose}>
      <div className="case">
        <LedDisplay
          messages={preview}
          playing={animated || size === "fit"}
          label={t.image.preview}
        />
      </div>
      {empty && (
        <Note icon={CircleAlert} tone="warn">
          <p>{t.image.empty}</p>
        </Note>
      )}
      {frames && count > 1 && (
        <Choice
          label={t.image.use}
          value={moving ? "all" : "first"}
          options={[
            { value: "all", label: t.image.animation(Math.min(count, MAX_FRAMES)) },
            { value: "first", label: t.image.first },
          ]}
          onChange={(value) => setMoving(value === "all")}
        />
      )}
      <Choice
        label={t.image.size}
        value={size}
        options={[
          { value: "fit", label: t.image.fit },
          { value: "fill", label: t.image.fill },
        ]}
        onChange={setSize}
      />
      {size === "fill" && (
        <div className="field">
          <span>{t.image.position}</span>
          <Slider
            label={t.image.position}
            value={position}
            min={0}
            max={100}
            text={percent(position)}
            onChange={setPosition}
          />
        </div>
      )}
      <div className="field">
        <span>{t.image.brightness}</span>
        <Slider
          label={t.image.brightness}
          value={brightness}
          min={-100}
          max={100}
          step={4}
          onChange={setBrightness}
        />
      </div>
      <div>
        <Toggle label={t.image.inverted} checked={inverted} onChange={setInverted} />
        <Toggle label={t.image.dither} checked={dither} onChange={setDither} />
      </div>
      <div className="dialog__actions">
        <Button onClick={onClose}>{t.cancel}</Button>
        <Button
          look="primary"
          disabled={!pictures.length || empty}
          onClick={() => onDone(pictures, animated ? read!.duration : 0)}
        >
          {t.image.done}
        </Button>
      </div>
    </Dialog>
  );
}
