import { FolderInput, MonitorDown, Plus, RotateCw, TriangleAlert } from "lucide-react";
import { type FormEvent, useDeferredValue, useMemo, useState } from "react";
import type { Badge } from "~/core/message";
import { useText } from "~/i18n";
import { useApp } from "~/platform/app";
import { addBadge, newMessage, useLibrary } from "~/storage/library";
import { changeSettings, useSettings } from "~/storage/settings";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { LedDisplay, prefersCalm } from "../parts/led-display";
import { previewsOf, titleOf } from "../preview";
import { go } from "../route";
import { SendDialog } from "../send/send-dialog";
import { ImportDialog } from "../share/import-dialog";
import { ShareDialog } from "../share/share-dialog";
import { Page } from "../shell";
import { DesignCard, Tile } from "./design-card";
import { ideas } from "./ideas";
import "./designs.css";

const SEARCH_FROM = 9;

function openNew(source?: Parameters<typeof addBadge>[0]) {
  go({ page: "design", id: addBadge(source).id });
}

function textMessage(text: string) {
  return newMessage({
    content: { kind: "text", text, inlays: [], font: "bold", twoLines: false },
    speed: 6,
  });
}

function Welcome() {
  const t = useText();
  const [text, setText] = useState("");
  const shown = useDeferredValue(text.trim() || t.welcome.sample);
  const messages = useMemo(() => previewsOf([textMessage(shown)]), [shown]);
  const create = (event: FormEvent) => {
    event.preventDefault();
    openNew({ messages: [textMessage(text.trim())] });
  };
  return (
    <div className="welcome">
      <div className="case">
        <LedDisplay messages={messages} playing={!prefersCalm()} label={t.preview.label} />
      </div>
      <form className="welcome__form" onSubmit={create}>
        <input
          className="input"
          aria-label={t.welcome.title}
          placeholder={t.welcome.placeholder}
          value={text}
          maxLength={200}
          enterKeyHint="go"
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" look="primary">
          {t.welcome.create}
        </Button>
      </form>
    </div>
  );
}

function Ideas({ title }: { title: string }) {
  const t = useText();
  const list = useMemo(
    () =>
      ideas(t).map((idea) => ({
        idea,
        messages: previewsOf(idea.messages.map((message) => newMessage(message))),
      })),
    [t],
  );
  return (
    <section className="section">
      <h2>{title}</h2>
      <ul className="designs">
        {list.map(({ idea, messages }) => (
          <Tile
            key={idea.name}
            title={idea.name}
            messages={messages}
            onOpen={() => openNew({ messages: idea.messages })}
          />
        ))}
      </ul>
    </section>
  );
}

function UpdateHint() {
  const t = useText().app;
  const update = useApp((app) => app.update);
  if (!update) return null;
  return (
    <Note icon={RotateCw}>
      <p>{t.update}</p>
      <div className="buttons">
        <Button look="primary" onClick={update}>
          {t.restart}
        </Button>
      </div>
    </Note>
  );
}

/** Offered once there is something to come back for. */
function InstallHint() {
  const t = useText();
  const install = useApp((app) => app.install);
  const dismissed = useSettings((settings) => settings.dismissed);
  if (!install || dismissed.includes("install")) return null;
  return (
    <Note icon={MonitorDown}>
      <p>{t.app.installHint}</p>
      <div className="buttons">
        <Button look="primary" onClick={install}>
          {t.app.install}
        </Button>
        <Button
          look="plain"
          onClick={() => changeSettings({ dismissed: [...dismissed, "install"] })}
        >
          {t.app.later}
        </Button>
      </div>
    </Note>
  );
}

export function DesignsPage() {
  const t = useText();
  const { badges, status, unsaved } = useLibrary();
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [sending, setSending] = useState<Badge | null>(null);
  const [sharing, setSharing] = useState<Badge | null>(null);

  const found = useMemo(() => {
    const words = query.trim().toLowerCase();
    return badges
      .filter((badge) => titleOf(badge).toLowerCase().includes(words))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [badges, query]);

  if (status === "loading") return <Page title={t.designs.title}>{null}</Page>;
  const first = !badges.length;

  return (
    <Page
      title={first ? t.welcome.title : t.designs.title}
      actions={
        <>
          <Button
            icon={FolderInput}
            className={first ? "" : "button--shrinks"}
            title={t.designs.import}
            onClick={() => setImporting(true)}
          >
            <span>{t.designs.import}</span>
          </Button>
          {!first && (
            <Button look="primary" icon={Plus} onClick={() => openNew()}>
              {t.designs.create}
            </Button>
          )}
        </>
      }
      band={first && <Welcome />}
    >
      {status === "failed" && (
        <Note icon={TriangleAlert} tone="warn">
          <strong>{t.designs.failed}</strong>
          {t.designs.failedHint}
        </Note>
      )}
      {unsaved && (
        <Note icon={TriangleAlert} tone="danger">
          {t.designs.unsaved}
        </Note>
      )}
      <UpdateHint />
      {!first && <InstallHint />}
      {badges.length >= SEARCH_FROM && (
        <input
          type="search"
          className="input designs__search"
          aria-label={t.designs.search}
          placeholder={t.designs.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {!first &&
        (found.length ? (
          <ul className="designs">
            {found.map((badge) => (
              <DesignCard
                key={badge.id}
                badge={badge}
                onSend={() => setSending(badge)}
                onShare={() => setSharing(badge)}
              />
            ))}
          </ul>
        ) : (
          <p className="hint">{t.designs.noMatch(query)}</p>
        ))}
      {!query && <Ideas title={first ? t.welcome.ideas : t.welcome.moreIdeas} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {sending && <SendDialog badge={sending} onClose={() => setSending(null)} />}
      {sharing && <ShareDialog badge={sharing} onClose={() => setSharing(null)} />}
    </Page>
  );
}
