import { type PointerEvent, type RefObject, useEffect, useRef, useState } from "react";

const START_PX = 6;
const HOLD_MS = 280;

/**
 * Lets the user drag the children of a list to another place. The children need `data-index`.
 * Fingers have to hold a moment first, so the row can still be scrolled.
 */
export function useReorder(
  list: RefObject<HTMLElement | null>,
  onMove: (from: number, to: number) => void,
) {
  const [dragged, setDragged] = useState<number | null>(null);
  const drag = useRef<{ index: number; x: number; y: number; active: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const element = list.current!;
    // React listens passively, that could not keep the browser from scrolling.
    const hold = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault();
    };
    element.addEventListener("touchmove", hold, { passive: false });
    return () => element.removeEventListener("touchmove", hold);
  }, [list]);

  const start = () => {
    if (!drag.current) return;
    drag.current.active = true;
    setDragged(drag.current.index);
    navigator.vibrate?.(12);
  };
  const stop = () => {
    clearTimeout(timer.current);
    if (drag.current?.active) setTimeout(() => setDragged(null));
    drag.current = null;
  };

  return {
    dragged,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLElement>) {
        const item = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
        if (!item || event.button) return;
        const { clientX: x, clientY: y } = event;
        drag.current = { index: Number(item.dataset.index), x, y, active: false };
        if (event.pointerType === "touch") timer.current = setTimeout(start, HOLD_MS);
      },
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const now = drag.current;
        if (!now) return;
        const moved = Math.hypot(event.clientX - now.x, event.clientY - now.y) > START_PX;
        if (!now.active) {
          if (!moved) return;
          if (event.pointerType === "touch") return stop();
          start();
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        for (const child of event.currentTarget.querySelectorAll<HTMLElement>("[data-index]")) {
          const box = child.getBoundingClientRect();
          const index = Number(child.dataset.index);
          const inside =
            event.clientX > box.left &&
            event.clientX < box.right &&
            event.clientY > box.top &&
            event.clientY < box.bottom;
          if (!inside || index === now.index) continue;
          onMove(now.index, index);
          now.index = index;
          setDragged(index);
          break;
        }
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onContextMenu(event: React.MouseEvent) {
        if (drag.current?.active) event.preventDefault();
      },
      onClickCapture(event: React.MouseEvent) {
        if (dragged !== null) event.stopPropagation();
      },
    },
  };
}
