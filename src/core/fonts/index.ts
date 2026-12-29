import bold from "./data/bold";
import boldMore from "./data/bold-more";
import slim from "./data/slim";
import small from "./data/small";
import tall from "./data/tall";
import tiny from "./data/tiny";

export const FONTS = ["bold", "tall", "slim", "small", "tiny"] as const;
export type FontId = (typeof FONTS)[number];

export interface Font {
  /** Width of a space, the gap between letters not included. */
  space: number;
  /** Height of capital letters. */
  capitals: number;
  /** Row of the baseline. */
  baseline: number;
  glyph(char: string): Uint16Array | undefined;
}

function parse(data: string): Map<string, Uint16Array> {
  const glyphs = new Map<string, Uint16Array>();
  for (const line of data.split("\n")) {
    const columns = line.slice(1).match(/.{3}/g) ?? [];
    glyphs.set(
      line[0]!,
      Uint16Array.from(columns, (hex) => Number.parseInt(hex, 16)),
    );
  }
  return glyphs;
}

function font(sources: string[], metrics: Pick<Font, "space" | "capitals" | "baseline">): Font {
  let maps: Map<string, Uint16Array>[] | undefined;
  return {
    ...metrics,
    glyph(char) {
      maps ??= sources.map(parse);
      for (const map of maps) {
        const glyph = map.get(char);
        if (glyph) return glyph;
      }
      return undefined;
    },
  };
}

const fonts: Record<FontId, Font> = {
  bold: font([bold, boldMore], { space: 3, capitals: 9, baseline: 9 }),
  tall: font([tall], { space: 3, capitals: 9, baseline: 9 }),
  slim: font([slim], { space: 3, capitals: 7, baseline: 8 }),
  small: font([small], { space: 2, capitals: 6, baseline: 8 }),
  tiny: font([tiny], { space: 2, capitals: 5, baseline: 7 }),
};

export function getFont(id: FontId): Font {
  return fonts[id];
}
