import { type PointerEvent, useLayoutEffect, useRef } from "react";
import { type Bitmap, ROWS, widthOf } from "~/core/bitmap";
import { useText } from "~/i18n";
import { useLedColor } from "../parts/led-display";
import { type Area, clampView, type View } from "./view";

interface Props {
  picture: Bitmap;
  view: View;
  area: Area;
  onView: (view: View) => void;
}

const MAX_SCALE = 3;
/** Same condition as in studio.css. */
const IN_HEADER = "(max-height: 30rem) and (max-width: 59.99rem)";

/** The whole picture in small, the frame shows what is visible and can be dragged. */
export function Overview({ picture, view, area, onView }: Props) {
  const t = useText();
  const color = useLedColor();
  const canvas = useRef<HTMLCanvasElement>(null);
  const columns = widthOf(picture);
  const space = matchMedia(IN_HEADER).matches ? area.width * 0.4 : area.width - 32;
  const scale = Math.min(MAX_SCALE, space / columns);
  const visible = area.width / view.pitch;

  useLayoutEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const size = Math.max(1, Math.round(scale * devicePixelRatio));
    Object.assign(element, { width: columns * size, height: ROWS * size });
    context.fillStyle = "#ffffff12";
    context.fillRect(0, 0, element.width, element.height);
    context.fillStyle = color;
    const gap = size > 2 ? 1 : 0;
    picture.columns.forEach((column, x) => {
      for (let y = 0; y < ROWS; y++)
        if ((column >> y) & 1) context.fillRect(x * size, y * size, size - gap, size - gap);
    });
  });

  const jump = (event: PointerEvent<HTMLElement>) => {
    if (event.type === "pointermove" && !event.buttons) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const box = canvas.current!.getBoundingClientRect();
    const x = (event.clientX - box.left) / scale - visible / 2;
    onView(clampView({ ...view, x }, area, columns));
  };

  return (
    <div className="overview" aria-hidden="true" title={t.draw.overview}>
      <div
        className="overview__strip"
        style={{ width: columns * scale }}
        onPointerDown={jump}
        onPointerMove={jump}
      >
        <canvas ref={canvas} style={{ width: "100%", height: ROWS * Math.max(2, scale) }} />
        <span
          style={{
            left: Math.max(0, view.x) * scale,
            width: Math.min(columns - Math.max(0, view.x), visible + Math.min(0, view.x)) * scale,
          }}
        />
      </div>
    </div>
  );
}
