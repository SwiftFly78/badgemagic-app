import {
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  EllipsisVertical,
  Layers,
  Pause,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { blank, COLS } from "~/core/bitmap";
import {
  addFrames,
  frameOf,
  MAX_FRAMES,
  moveFrame,
  removeFrame,
  type Sketch,
  showFrame,
  visible,
} from "~/core/sketch";
import { useText } from "~/i18n";
import { IconButton } from "../parts/button";
import { Menu } from "../parts/menu";
import { Pixels } from "../parts/pixels";
import { useReorder } from "../parts/use-reorder";

interface Props {
  sketch: Sketch;
  playing: boolean;
  ghost: boolean;
  onPlay: (playing: boolean) => void;
  onGhost: (ghost: boolean) => void;
  onCommit: (sketch: Sketch) => void;
  onCopy: () => void;
  onPaste: () => void;
}

export function FramesBar(props: Props) {
  const { sketch, playing, ghost, onPlay, onGhost, onCommit, onCopy, onPaste } = props;
  const t = useText();
  const { frames, at } = sketch;
  const list = useRef<HTMLUListElement>(null);
  const full = frames.length >= MAX_FRAMES;
  const { dragged, handlers } = useReorder(list, (from, to) =>
    onCommit(moveFrame(showFrame(sketch, from), to)),
  );

  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${at}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [at]);

  return (
    <div className="frames">
      <IconButton
        icon={playing ? Pause : Play}
        label={playing ? t.preview.pause : t.preview.play}
        disabled={frames.length < 2}
        onClick={() => onPlay(!playing)}
      />
      <IconButton
        icon={Layers}
        label={t.draw.ghost}
        className="frames__extra"
        aria-pressed={ghost}
        onClick={() => onGhost(!ghost)}
      />
      <ul ref={list} className="frames__list" aria-label={t.draw.frames} {...handlers}>
        {frames.map((frame, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: equal frames have no other identity
            key={i}
            data-index={i}
            data-dragged={dragged === i || undefined}
          >
            <button
              type="button"
              className="frames__item"
              aria-label={t.draw.frame(i + 1)}
              aria-current={i === at || undefined}
              onClick={() => onCommit(showFrame(sketch, i))}
            >
              <span className="frames__leds">
                <Pixels picture={i === at ? visible(sketch) : frame} size="0.125rem" />
              </span>
              <span className="numbers">{i + 1}</span>
            </button>
          </li>
        ))}
      </ul>
      <IconButton
        icon={CopyPlus}
        label={t.draw.duplicateFrame}
        disabled={full}
        onClick={() => onCommit(addFrames(sketch, [visible(sketch)]))}
      />
      <IconButton
        icon={Plus}
        label={t.draw.addFrame}
        className="frames__extra"
        disabled={full}
        onClick={() => onCommit(addFrames(sketch, [blank(COLS)]))}
      />
      <Menu
        icon={EllipsisVertical}
        label={`${t.more}: ${t.draw.frame(at + 1)}`}
        items={[
          {
            label: t.draw.addFrame,
            icon: Plus,
            disabled: full,
            onSelect: () => onCommit(addFrames(sketch, [blank(COLS)])),
          },
          {
            label: ghost ? t.draw.noGhost : t.draw.ghost,
            icon: Layers,
            onSelect: () => onGhost(!ghost),
          },
          { label: t.draw.copyFrame, icon: Copy, apart: true, onSelect: onCopy },
          { label: t.draw.pasteFrame, icon: ClipboardPaste, onSelect: onPaste },
          {
            label: t.draw.frameBack,
            icon: ArrowLeft,
            apart: true,
            disabled: !at,
            onSelect: () => onCommit(moveFrame(sketch, at - 1)),
          },
          {
            label: t.draw.frameOn,
            icon: ArrowRight,
            disabled: at === frames.length - 1,
            onSelect: () => onCommit(moveFrame(sketch, at + 1)),
          },
          {
            label: t.draw.deleteFrame,
            icon: Trash2,
            danger: true,
            apart: true,
            disabled: frames.length < 2,
            onSelect: () => onCommit(removeFrame(sketch)),
          },
        ]}
      />
      <span className="hidden" aria-live="polite">
        {t.draw.frame(at + 1)}, {widthOfText(frameOf(sketch))}
      </span>
    </div>
  );
}

const widthOfText = ({ columns }: { columns: Uint16Array }) => `${columns.length} × 11`;
