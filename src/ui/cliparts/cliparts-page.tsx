import {
  Copy,
  CopyPlus,
  EllipsisVertical,
  FileDown,
  IdCard,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { type Bitmap, blank, COLS, isEmpty, widthOf } from "~/core/bitmap";
import { writePackage } from "~/core/exchange";
import { INLAY } from "~/core/text";
import { useText } from "~/i18n";
import { copyPicture } from "~/platform/clipboard";
import { fileName, saveFile } from "~/platform/files";
import { addBadge, addClipart, newMessage, removeClipart, useLibrary } from "~/storage/library";
import { Tile } from "../designs/design-card";
import { Button } from "../parts/button";
import { Dialog } from "../parts/dialog";
import { LedDisplay } from "../parts/led-display";
import { Menu } from "../parts/menu";
import { tell } from "../parts/toast";
import { previewOf } from "../preview";
import { go, pathOf } from "../route";
import { Page } from "../shell";
import { ClipartGrid, type PickerEntry, useClipartGroups } from "./clipart-picker";
import "../designs/designs.css";
import "./clipart-picker.css";

const NEW_WIDTH = 16;

const stillOf = (picture: Bitmap) => [
  previewOf(newMessage({ content: { kind: "drawing", picture }, mode: "fixed" })),
];

/** The clipart is part of a text, so words can be added next to it. */
function openInDesign(picture: Bitmap): void {
  const message = newMessage({
    content: { kind: "text", text: INLAY, inlays: [picture], font: "bold", twoLines: false },
    mode: widthOf(picture) > COLS ? "left" : "fixed",
  });
  go({ page: "design", id: addBadge({ messages: [message] }).id });
}

const edit = (name: string, picture: Bitmap) =>
  go({ page: "clipart", id: addClipart({ name, picture }).id });

function Details({ entry, onClose }: { entry: PickerEntry; onClose: () => void }) {
  const t = useText();
  const { name, picture } = entry;
  const messages = useMemo(() => stillOf(picture), [picture]);
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="case">
        <LedDisplay messages={messages} playing={false} label={name} />
      </div>
      <div className="buttons">
        <Button look="primary" icon={IdCard} onClick={() => openInDesign(picture)}>
          {t.cliparts.use}
        </Button>
        <Button icon={Pencil} onClick={() => edit(t.designs.copyOf(name), picture)}>
          {t.cliparts.editCopy}
        </Button>
        <Button
          icon={Copy}
          onClick={() => {
            void copyPicture(picture);
            tell(t.draw.copied);
          }}
        >
          {t.copy}
        </Button>
      </div>
    </Dialog>
  );
}

function OwnTile({ entry }: { entry: PickerEntry }) {
  const t = useText();
  const { id, name, picture } = entry;
  const messages = useMemo(() => stillOf(picture), [picture]);
  const save = () => {
    const json = JSON.stringify(writePackage([], [{ name, picture }]));
    saveFile(new Blob([json], { type: "application/json" }), fileName(name, "json"));
  };
  return (
    <Tile title={name} messages={messages} href={pathOf({ page: "clipart", id })}>
      <Menu
        icon={EllipsisVertical}
        label={`${t.more}: ${name}`}
        className="design__menu"
        items={[
          {
            label: t.cliparts.use,
            icon: IdCard,
            disabled: isEmpty(picture),
            onSelect: () => openInDesign(picture),
          },
          {
            label: t.duplicate,
            icon: CopyPlus,
            onSelect: () => addClipart({ name: t.designs.copyOf(name), picture }),
          },
          {
            label: t.copy,
            icon: Copy,
            disabled: isEmpty(picture),
            onSelect: () => {
              void copyPicture(picture);
              tell(t.draw.copied);
            },
          },
          { label: t.cliparts.export, icon: FileDown, onSelect: save },
          {
            label: t.delete,
            icon: Trash2,
            danger: true,
            apart: true,
            onSelect: () => tell(t.cliparts.deleted, { label: t.undo, run: removeClipart(id) }),
          },
        ]}
      />
    </Tile>
  );
}

export function ClipartsPage() {
  const t = useText();
  const { cliparts, status } = useLibrary();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<PickerEntry | null>(null);
  const groups = useClipartGroups(useDeferredValue(query));
  const own = groups.find((group) => group.own)?.entries ?? [];

  return (
    <Page
      title={t.cliparts.title}
      actions={
        <Button look="primary" icon={Plus} onClick={() => edit("", blank(NEW_WIDTH))}>
          {t.cliparts.create}
        </Button>
      }
    >
      <input
        type="search"
        className="input designs__search"
        aria-label={t.cliparts.search}
        placeholder={t.cliparts.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {(own.length > 0 || !query) && status !== "loading" && (
        <section className="section">
          <h2>{t.cliparts.own}</h2>
          {own.length ? (
            <ul className="designs">
              {own.map((entry) => (
                <OwnTile key={entry.id} entry={entry} />
              ))}
            </ul>
          ) : (
            <p className="hint">{t.cliparts.ownEmpty}</p>
          )}
          {cliparts.length > 1 && !query && (
            <div className="buttons">
              <Button
                icon={FileDown}
                onClick={() =>
                  saveFile(
                    new Blob([JSON.stringify(writePackage([], cliparts))], {
                      type: "application/json",
                    }),
                    fileName(t.cliparts.title, "json"),
                  )
                }
              >
                {t.cliparts.exportAll}
              </Button>
            </div>
          )}
        </section>
      )}
      <ClipartGrid groups={groups.filter((group) => !group.own)} heading="h2" onPick={setShown} />
      {!groups.length && <p className="hint">{t.cliparts.noMatch(query)}</p>}
      {shown && <Details entry={shown} onClose={() => setShown(null)} />}
    </Page>
  );
}
