import { create } from "zustand";
import { BRIGHTNESS, type Brightness } from "~/core/encode";

export const LANGUAGES = ["en", "de", "it", "ru", "hi", "bn"] as const;
export type Language = (typeof LANGUAGES)[number];

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const LED_COLORS = ["red", "orange", "yellow", "green", "blue", "pink", "white"] as const;
export type LedColor = (typeof LED_COLORS)[number];

export const FIRMWARES = ["auto", "original", "open"] as const;
export type Firmware = (typeof FIRMWARES)[number];

export const CONNECTIONS = ["bluetooth", "usb"] as const;
export type Connection = (typeof CONNECTIONS)[number];

export interface Settings {
  /** Without a choice the language of the browser is used. */
  language: Language | null;
  theme: Theme;
  led: LedColor;
  firmware: Firmware;
  brightness: Brightness;
  connection: Connection;
  /** The browser's id of the badge that was used last. */
  badge: string | null;
  /** Hints the user has closed. */
  dismissed: readonly string[];
}

const KEY = "badgemagic.settings";

const DEFAULTS: Settings = {
  language: null,
  theme: "system",
  led: "red",
  firmware: "auto",
  brightness: 100,
  connection: "bluetooth",
  badge: null,
  dismissed: [],
};

function oneOf<T>(values: readonly T[], value: unknown, fallback: T): T {
  return values.includes(value as T) ? (value as T) : fallback;
}

export function readSettings(text: string | null): Settings {
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text ?? "{}") ?? {};
  } catch {
    // Damaged settings are replaced by the defaults.
  }
  return {
    language: oneOf([null, ...LANGUAGES], json.language, DEFAULTS.language),
    theme: oneOf(THEMES, json.theme, DEFAULTS.theme),
    led: oneOf(LED_COLORS, json.led, DEFAULTS.led),
    firmware: oneOf(FIRMWARES, json.firmware, DEFAULTS.firmware),
    brightness: oneOf(BRIGHTNESS, json.brightness, DEFAULTS.brightness),
    connection: oneOf(CONNECTIONS, json.connection, DEFAULTS.connection),
    badge: typeof json.badge === "string" ? json.badge : null,
    dismissed: Array.isArray(json.dismissed)
      ? json.dismissed.filter((entry) => typeof entry === "string")
      : [],
  };
}

function load(): Settings {
  try {
    return readSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULTS;
  }
}

export const useSettings = create<Settings>(load);

export function changeSettings(change: Partial<Settings>): void {
  useSettings.setState(change);
  try {
    localStorage.setItem(KEY, JSON.stringify(useSettings.getState()));
  } catch {
    // Private windows may forbid it, the change is used until the page closes.
  }
}

if (typeof window !== "undefined")
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key === KEY) useSettings.setState(readSettings(newValue));
  });
