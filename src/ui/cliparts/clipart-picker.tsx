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

export interface Group {
  title: string;
  own: boolean;
  entries: PickerEntry[];
}

export function useClipartGroups(query: string): Group[] {
  const t = useText();
  const own = useLibrary((library) => library.cliparts);
  return useMemo(() => {
    const words = query.trim().toLowerCase();
    const groups = [
      {
        title: t.cliparts.own,
        own: true,
        entries: own.map(({ id, name, picture }) => ({
          id,
          name: name || t.cliparts.unnamed,
          picture,
        })),
      },
      ...CATEGORIES.map((category) => ({
        title: t.cliparts.categories[category] ?? category,
        own: false,
        entries: CLIPARTS.filter((clipart) => clipart.category === category).map(
          ({ id, picture }) => ({ id, name: t.cliparts.names[id] ?? id, picture }),
        ),
      })),
    ];
    return groups
      .map(({ title, own: mine, entries }) => ({
        title,
        own: mine,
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

/** Groups of pictures to choose from. */
export function ClipartGrid({
  groups,
  heading: Heading,
  onPick,
}: Pick<Props, "onPick"> & { groups: Group[]; heading: "h2" | "h3" }) {
  return groups.map(({ title, entries }) => (
    <section key={title} className="picker__group">
      <Heading>{title}</Heading>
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
  ));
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
        data-first
        aria-label={t.cliparts.search}
        placeholder={t.cliparts.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <ClipartGrid groups={groups} heading="h3" onPick={onPick} />
      {!groups.length && <p className="hint">{t.cliparts.noMatch(query)}</p>}
    </Dialog>
  );
}
