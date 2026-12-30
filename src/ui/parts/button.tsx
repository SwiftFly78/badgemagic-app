import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentType, ReactNode, Ref } from "react";
import { keysOf } from "~/i18n";

type Native = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

interface ButtonProps extends Native {
  look?: "soft" | "primary" | "plain" | "danger";
  icon?: LucideIcon;
  busy?: boolean;
  wide?: boolean;
  children: ReactNode;
}

export function Button({
  look = "soft",
  icon: Icon,
  busy,
  wide,
  children,
  className = "",
  ...rest
}: ButtonProps) {
  const classes = ["button", `button--${look}`, wide && "button--wide", className];
  return (
    <button type="button" {...rest} className={classes.filter(Boolean).join(" ")}>
      {busy ? <LoaderCircle className="spin" /> : Icon && <Icon />}
      {children}
    </button>
  );
}

interface ToolButtonProps extends Native {
  icon: ComponentType;
  label: string;
  /** Explains a short label in the tooltip. */
  hint?: string;
  keys?: string;
}

/** A small label below the icon, for the tools of the editor. */
export function ToolButton({ icon: Icon, label, hint, keys, ...rest }: ToolButtonProps) {
  const title = hint ?? label;
  return (
    <button
      type="button"
      title={keys ? `${title} (${keysOf(keys)})` : title}
      {...rest}
      className="tool"
    >
      <Icon />
      <span>{label}</span>
    </button>
  );
}

interface IconButtonProps extends Native {
  icon: LucideIcon;
  label: string;
  /** Shown behind the label in the tooltip. */
  keys?: string;
}

export function IconButton({ icon: Icon, label, keys, className = "", ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={keys ? `${label} (${keysOf(keys)})` : label}
      {...rest}
      className={`button button--icon ${className}`}
    >
      <Icon />
    </button>
  );
}
