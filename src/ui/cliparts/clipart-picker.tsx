import { useDeferredValue, useMemo, useState } from "react";
import type { Bitmap } from "~/core/bitmap";
import { CATEGORIES, CLIPARTS } from "~/core/cliparts";
import { useText } from "~/i18n";
import { useLibrary } from "~/storage/library";
import { Dialog } from "../parts/dialog";
import { Pixels } from "../parts/pixels";
import "./clipart-picker.css";

export interface PickerEntry {
  id: string;
  name: string;
  picture: Bitmap;
}

export function useClipartGroups(query: string): { title: string; entries: PickerEntry[] }[] {
  const t = useText();
  const own = useLibrary((library) => library.cliparts);
  return useMemo(() => {
    const words = query.trim().toLowerCase();
    const groups = [
      {
        title: t.cliparts.own,
        entries: own.map(({ id, name, picture }) => ({
          id,
          name: name || t.cliparts.unnamed,
          picture,
        })),
      },
      ...CATEGORIES.map((category) => ({
        title: t.cliparts.categories[category] ?? category,
        entries: CLIPARTS.filter((clipart) => clipart.category === category).map(
          ({ id, picture }) => ({ id, name: t.cliparts.names[id] ?? id, picture }),
        ),
      })),
    ];
    return groups
      .map(({ title, entries }) => ({
        title,
        entries: title.toLowerCase().includes(words)
          ? entries
          : entries.filter(({ id, name }) => `${name} ${id}`.toLowerCase().includes(words)),
      }))
      .filter(({ entries }) => entries.length);
  }, [t, own, query]);
}

interface Props {
  onPick: (entry: PickerEntry) => void;
  onClose: () => void;
}

export function ClipartPicker({ onPick, onClose }: Props) {
  const t = useText();
  const [query, setQuery] = useState("");
  const groups = useClipartGroups(useDeferredValue(query));
  return (
    <Dialog title={t.cliparts.pick} onClose={onClose} large>
      <input
        type="search"
        className="input picker__search"
        aria-label={t.cliparts.search}
        placeholder={t.cliparts.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {groups.map(({ title, entries }) => (
        <section key={title} className="picker__group">
          <h3>{title}</h3>
          <div className="picker__grid">
            {entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="picker__item"
                title={entry.name}
                aria-label={entry.name}
                onClick={() => onPick(entry)}
              >
                <Pixels picture={entry.picture} />
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && <p className="hint">{t.cliparts.noMatch(query)}</p>}
    </Dialog>
  );
}
