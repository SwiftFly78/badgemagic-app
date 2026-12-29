import { create } from "zustand";
import { LANGUAGES, type Language, useSettings } from "~/storage/settings";
import en, { type Messages } from "./en";

export type { Messages } from "./en";

const loaders: Partial<Record<Language, () => Promise<{ default: Messages }>>> = {
  de: () => import("./de"),
};

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  de: "Deutsch",
  it: "Italiano",
  ru: "Русский",
  hi: "हिन्दी",
  bn: "বাংলা",
};

/** The texts in the current language. */
export const useText = create<Messages>(() => en);
export const getText = (): Messages => useText.getState();

function currentLanguage(): Language {
  const { language } = useSettings.getState();
  if (language) return language;
  for (const wanted of navigator.languages) {
    const found = LANGUAGES.find((entry) => wanted.toLowerCase().split("-")[0] === entry);
    if (found) return found;
  }
  return "en";
}

let active: Language | undefined;

export async function applyLanguage(): Promise<void> {
  const language = currentLanguage();
  if (language === active) return;
  active = language;
  const messages =
    (await loaders[language]?.().then(
      (module) => module.default,
      () => undefined,
    )) ?? en;
  if (language !== active) return;
  document.documentElement.lang = messages === en ? "en" : language;
  useText.setState(messages, true);
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "2 hours ago" in the language of the app. */
export function timeAgo(time: number, now = Date.now()): string {
  const seconds = Math.round((now - time) / 1000);
  const format = new Intl.RelativeTimeFormat(document.documentElement.lang, { numeric: "auto" });
  for (const [unit, size] of UNITS)
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  return getText().justNow;
}
