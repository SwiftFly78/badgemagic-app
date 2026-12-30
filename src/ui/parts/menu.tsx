import type { LucideIcon } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { keysOf } from "~/i18n";
import { IconButton } from "./button";

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  keys?: string;
  /** Draws a line above. */
  apart?: boolean;
}

interface Props {
  icon: LucideIcon;
  label: string;
  items: readonly (MenuItem | false | undefined)[];
  className?: string;
}

const MARGIN = 8;

export function Menu({ icon, label, items, className }: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const entries = items.filter((item): item is MenuItem => !!item);

  const place = () => {
    const anchor = button.current!.getBoundingClientRect();
    const box = menu.current!;
    const left = Math.min(anchor.right - box.offsetWidth, innerWidth - box.offsetWidth - MARGIN);
    const below = anchor.bottom + 4;
    const fits = below + box.offsetHeight + MARGIN <= innerHeight;
    box.style.left = `${Math.max(MARGIN, left)}px`;
    box.style.top = `${fits ? below : Math.max(MARGIN, anchor.top - 4 - box.offsetHeight)}px`;
  };

  const moveFocus = (event: KeyboardEvent) => {
    const buttons = [...menu.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
    const now = buttons.indexOf(document.activeElement as HTMLElement);
    const targets: Record<string, number> = {
      ArrowDown: (now + 1) % buttons.length,
      ArrowUp: (now - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    buttons[target]?.focus();
  };

  return (
    <>
      <IconButton
        ref={button}
        icon={icon}
        label={label}
        className={className}
        popoverTarget={id}
        aria-haspopup="menu"
        aria-expanded={open}
      />
      <div
        ref={menu}
        id={id}
        className="menu"
        popover="auto"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={moveFocus}
        onToggle={(event) => {
          const isOpen = event.newState === "open";
          setOpen(isOpen);
          if (!isOpen) return;
          place();
          menu.current!.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
        }}
      >
        {entries.map(({ label: text, icon: Icon, onSelect, danger, disabled, keys, apart }) => (
          <div key={text} role="none">
            {apart && <hr />}
            <button
              type="button"
              role="menuitem"
              className={danger ? "menu__danger" : undefined}
              disabled={disabled}
              onClick={() => {
                menu.current!.hidePopover();
                onSelect();
              }}
            >
              <Icon />
              <span>{text}</span>
              {keys && <kbd>{keysOf(keys)}</kbd>}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
