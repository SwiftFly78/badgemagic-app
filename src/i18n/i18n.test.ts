import { expect, it } from "vitest";
import { animationPresets } from "~/core/animations";
import { CATEGORIES, CLIPARTS, pictureOfEmoji } from "~/core/cliparts";
import { layoutText } from "~/core/text";
import { loaders } from ".";
import en, { type Messages } from "./en";

const languages: [string, Messages][] = [["en", en]];
for (const [language, load] of Object.entries(loaders))
  languages.push([language, (await load()).default]);

/** All texts with their path, functions are called with sample values. */
function textsOf(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return [[path, String(value(2, 3, true))]];
  return Object.entries(value as object).flatMap(([key, entry]) =>
    textsOf(entry, path ? `${path}.${key}` : key),
  );
}

it.each(languages)("has every text in %s", (_, messages) => {
  const texts = new Map(textsOf(messages));
  expect([...texts.keys()].sort()).toEqual(
    textsOf(en)
      .map(([path]) => path)
      .sort(),
  );
  for (const [path, text] of texts) {
    expect(text.trim(), path).not.toBe("");
    expect(text, path).not.toMatch(/ {2}|undefined|\u2014/);
  }
});

it.each(languages)("names all pictures and animations in %s", (_, messages) => {
  const { names, categories } = messages.cliparts;
  expect(Object.keys(names).sort()).toEqual(CLIPARTS.map(({ id }) => id).sort());
  expect(Object.keys(categories).sort()).toEqual([...CATEGORIES].sort());
  const animations = animationPresets()
    .map(({ id }) => id)
    .sort();
  expect(Object.keys(messages.animation.names).sort()).toEqual(animations);
  expect(new Set(Object.values(names)).size).toBe(CLIPARTS.length);
});

it.each(languages)("can show its own ideas on the badge in %s", (language, messages) => {
  if (["hi", "bn"].includes(language)) return;
  const samples = textsOf(messages.ideas).filter(([path]) => !path.endsWith("title"));
  for (const [path, text] of [...samples, ["sample", messages.welcome.sample]]) {
    const source = { text: text!, inlays: [], font: "bold", twoLines: false } as const;
    expect(layoutText(source, false, { emoji: pictureOfEmoji }).missing, path).toEqual([]);
  }
});

it("uses the right plural in Russian", async () => {
  const { designs } = (await loaders.ru()).default;
  expect([1, 2, 5, 21].map(designs.messages)).toEqual([
    "1 сообщение",
    "2 сообщения",
    "5 сообщений",
    "21 сообщение",
  ]);
});
