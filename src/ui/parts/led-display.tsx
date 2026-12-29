import { useEffect, useRef, useState } from "react";
import { COLS, ROWS } from "~/core/bitmap";
import type { Encoded } from "~/core/encode";
import { drawStep, posterStep, showAt } from "~/core/player";
import { mirror, useSession } from "~/device/session";
import { useSettings } from "~/storage/settings";
import { LED_HEX, paintLeds } from "./leds";

export function useLedColor(): string {
  return LED_HEX[useSettings((settings) => settings.led)];
}

export function prefersCalm(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface Props {
  messages: readonly Encoded[];
  playing: boolean;
  /** Changes when the animation has to start again. */
  start?: string;
  /** Describes what can be seen. Without it the picture is only decoration. */
  label?: string;
  onIndex?: (index: number) => void;
  /** Shown instead of the messages. */
  still?: Uint16Array;
  /** Also shown on a connected badge, if the user wants that. */
  live?: boolean;
}

const DARK = new Uint16Array(COLS);

/** The display of the badge. While it does not play it shows a typical moment. */
export function LedDisplay({ messages, playing, start = "", label, onIndex, still, live }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const color = useLedColor();
  const mirrors = useSession((session) => session.mirroring) && live;
  const clock = useRef({ start, elapsed: 0 });
  const report = useRef(onIndex);
  report.current = onIndex;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.round(entry!.contentRect.width * devicePixelRatio));
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !width) return;
    // Half an LED of space around, so the glow is not cut off.
    const pitch = Math.max(1, Math.floor(width / (COLS + 1)));
    element.width = width;
    element.height = Math.round((width / (COLS + 1)) * (ROWS + 1));
    const left = Math.floor((width - pitch * COLS) / 2);
    const top = Math.floor((element.height - pitch * ROWS) / 2);
    if (clock.current.start !== start) clock.current = { start, elapsed: 0 };
    const time = clock.current;

    let painted = "";
    const paint = (columns: Uint16Array) => {
      const key = columns.join();
      if (key === painted) return;
      painted = key;
      context.clearRect(0, 0, element.width, element.height);
      paintLeds(context, columns, { pitch, color, left, top });
      if (mirrors) void mirror(columns);
    };
    const [first] = messages;
    if (still || !first) {
      paint(still ?? DARK);
      return;
    }
    if (!playing) {
      if (time.elapsed) paint(showAt(messages, time.elapsed).columns);
      else paint(drawStep(first, posterStep(first)));
      return;
    }
    let last: number | undefined;
    let shown = -1;
    let request = 0;
    const tick = (now: number) => {
      time.elapsed += Math.min(250, now - (last ?? now));
      last = now;
      const { columns, index } = showAt(messages, time.elapsed);
      paint(columns);
      if (index !== shown) {
        shown = index;
        report.current?.(index);
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [messages, playing, start, width, color, still, mirrors]);

  return (
    <canvas
      ref={canvas}
      className="leds"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={!label}
      style={{ aspectRatio: `${COLS + 1} / ${ROWS + 1}` }}
    />
  );
}
