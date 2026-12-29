import { Unlink } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { type Package, unpackLink } from "~/core/exchange";
import { useText } from "~/i18n";
import { newMessage } from "~/storage/library";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { LedDisplay, prefersCalm } from "../parts/led-display";
import { previewsOf } from "../preview";
import { go } from "../route";
import { keep } from "./receive";

/** Shows what is in a link before it becomes part of the library. */
export function LinkDialog({ code }: { code: string }) {
  const t = useText();
  const [content, setContent] = useState<Package | "damaged" | null>(null);

  useEffect(() => {
    let current = true;
    unpackLink(code).then(
      (found) => current && setContent(found),
      () => current && setContent("damaged"),
    );
    return () => {
      current = false;
    };
  }, [code]);

  const received = content === "damaged" ? null : content;
  const messages = useMemo(
    () =>
      previewsOf(
        (received?.badges ?? []).flatMap((badge) =>
          badge.messages.map((message) => newMessage(message)),
        ),
      ),
    [received],
  );
  const leave = () => go({ page: "designs" }, { replace: true });

  if (content === "damaged")
    return (
      <Dialog title={t.import.damaged} onClose={leave}>
        <Note icon={Unlink} tone="danger">
          <p>{t.import.damagedHint}</p>
        </Note>
        <div className="dialog__actions">
          <Button onClick={leave}>{t.close}</Button>
        </div>
      </Dialog>
    );
  if (!received) return null;
  return (
    <Dialog title={received.badges[0]?.name || t.import.received} onClose={leave}>
      <div className="case">
        <LedDisplay messages={messages} playing={!prefersCalm()} label={t.preview.label} />
      </div>
      <div className="dialog__actions">
        <Button onClick={leave}>{t.cancel}</Button>
        <Button
          look="primary"
          onClick={() => {
            leave();
            keep(received);
          }}
        >
          {t.import.keep}
        </Button>
      </div>
    </Dialog>
  );
}
