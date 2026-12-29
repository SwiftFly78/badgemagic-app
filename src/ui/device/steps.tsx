import { type Bitmap, fromRows } from "~/core/bitmap";
import { useText } from "~/i18n";
import { Pixels } from "../parts/pixels";

/** What the badge shows while it can be found. */
export const BLUETOOTH: Bitmap = fromRows([
  "...#...",
  "...##..",
  "...#.#.",
  "#..#..#",
  ".#.#.#.",
  "..###..",
  ".#.#.#.",
  "#..#..#",
  "...#.#.",
  "...##..",
  "...#...",
]);

/** Numbered instructions. "%" stands for the Bluetooth symbol of the badge. */
export function Steps({ items }: { items: readonly (string | null)[] }) {
  const t = useText();
  return (
    <ol className="steps">
      {items
        .filter((item) => item !== null)
        .map((item) => {
          const [before, after] = item.split("%");
          return (
            <li key={item}>
              <span>
                {before}
                {after !== undefined && (
                  <>
                    <span className="steps__symbol case" role="img" aria-label={t.send.symbol}>
                      <Pixels picture={BLUETOOTH} size="0.125rem" />
                    </span>
                    {after}
                  </>
                )}
              </span>
            </li>
          );
        })}
    </ol>
  );
}
