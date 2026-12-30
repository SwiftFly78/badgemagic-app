import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { useText } from "~/i18n";
import { IconButton } from "./button";

interface Props {
  title: string;
  onClose: () => void;
  large?: boolean;
  /** Set while closing would lose or break something. */
  locked?: boolean;
  /** Without anything to click, the keyboard needs the text itself to scroll. */
  textOnly?: boolean;
  children: ReactNode;
}

/** Rendered only while it is open. On phones it comes from below. */
export function Dialog({ title, onClose, large, locked, textOnly, children }: Props) {
  const t = useText();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    // Otherwise the browser would choose the close button.
    const first = matchMedia("(pointer: fine)").matches && element.querySelector("[data-first]");
    (first instanceof HTMLElement ? first : element).focus();
    return () => element.close();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog already
    <dialog
      ref={dialog}
      className={large ? "dialog dialog--large" : "dialog"}
      aria-labelledby={id}
      tabIndex={-1}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      <div className="dialog__frame">
        <header className="dialog__head">
          <h2 id={id}>{title}</h2>
          {!locked && <IconButton icon={X} label={t.close} onClick={onClose} />}
        </header>
        <div className="dialog__body" tabIndex={textOnly ? 0 : undefined}>
          {children}
        </div>
      </div>
    </dialog>
  );
}
