import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Button } from "./button";

interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

const useToast = create<{ toast: Toast | null }>(() => ({ toast: null }));
let count = 0;

/** Tells what has happened, optionally with a way back. */
export function tell(text: string, action?: Toast["action"]): void {
  useToast.setState({ toast: { id: ++count, text, action } });
}

export function Toasts() {
  const { toast } = useToast();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toast) return;
    const element = box.current!;
    // The lower edge of the editor is full of buttons, the upper edge of the drawing is free.
    const board = document.querySelector(".canvas")?.getBoundingClientRect();
    element.style.inset = board
      ? `${board.top + 12}px ${innerWidth - board.right}px auto ${board.left}px`
      : "";
    // Moves above dialogs that were opened later.
    element.hidePopover();
    element.showPopover();
    const timer = setTimeout(() => useToast.setState({ toast: null }), toast.action ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div ref={box} className="toast" popover="manual" role="status">
      {toast && (
        <div key={toast.id} className="toast__box">
          <p>{toast.text}</p>
          {toast.action && (
            <Button
              onClick={() => {
                toast.action?.run();
                useToast.setState({ toast: null });
              }}
            >
              {toast.action.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
