import { Clapperboard, FileDown, Info, Link, QrCode, Share2 } from "lucide-react";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { writePackage } from "~/core/exchange";
import { writeGif } from "~/core/gif";
import type { Badge } from "~/core/message";
import { filmOf } from "~/core/player";
import { useText } from "~/i18n";
import { fileName, saveFile } from "~/platform/files";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { useLedColor } from "../parts/led-display";
import { tell } from "../parts/toast";
import { previewsOf, titleOf } from "../preview";
import { linkTo } from "./link";
import "./share.css";

/** Cameras have trouble with codes that are more crowded. */
const MAX_CODE = 1400;
const MAX_PICTURES = 500;

function Code({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, "L");
    code.addData(text, "Byte");
    code.make();
    const count = code.getModuleCount();
    let dots = "";
    for (let y = 0; y < count; y++)
      for (let x = 0; x < count; x++) if (code.isDark(y, x)) dots += `M${x} ${y}h1v1h-1z`;
    return { size: count, path: dots };
  }, [text]);
  return (
    <svg
      className="code"
      role="img"
      aria-label={label}
      viewBox={`-4 -4 ${size + 8} ${size + 8}`}
      shapeRendering="crispEdges"
    >
      <path d={path} />
    </svg>
  );
}

export function ShareDialog({ badge, onClose }: { badge: Badge; onClose: () => void }) {
  const t = useText();
  const color = useLedColor();
  const [link, setLink] = useState<string>();
  const [busy, setBusy] = useState(false);
  const title = titleOf(badge);
  const messages = useMemo(() => previewsOf(badge.messages), [badge.messages]);

  useEffect(() => {
    void linkTo(badge).then(setLink);
  }, [badge]);

  const copy = () =>
    navigator.clipboard.writeText(link!).then(
      () => tell(t.share.copied),
      () => tell(t.share.notCopied),
    );
  const saveGif = async () => {
    setBusy(true);
    // Lets the button show that something happens.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const bytes = writeGif(filmOf(messages, MAX_PICTURES), color) as Uint8Array<ArrayBuffer>;
    setBusy(false);
    const file = new File([bytes], fileName(title, "gif"), { type: "image/gif" });
    const touch = matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare?.({ files: [file] }))
      try {
        return await navigator.share({ files: [file] });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    saveFile(file, file.name);
  };
  const save = () => {
    const json = JSON.stringify(writePackage([{ name: title, messages: badge.messages }]));
    saveFile(new Blob([json], { type: "application/json" }), fileName(title, "json"));
  };

  return (
    <Dialog title={t.share.title} onClose={onClose}>
      {link &&
        (link.length <= MAX_CODE ? (
          <div className="share__code">
            <Code text={link} label={t.share.code} />
            <p>{t.share.scan}</p>
          </div>
        ) : (
          <Note icon={QrCode}>
            <p>{t.share.tooBig}</p>
          </Note>
        ))}
      <div className="share__ways">
        <Button look="primary" icon={Link} disabled={!link} onClick={copy}>
          {t.share.copyLink}
        </Button>
        {"share" in navigator && (
          <Button
            icon={Share2}
            disabled={!link}
            onClick={() => navigator.share({ title, url: link }).catch(() => {})}
          >
            {t.share.send}
          </Button>
        )}
        <Button icon={FileDown} onClick={save}>
          {t.share.file}
        </Button>
        <Button icon={Clapperboard} busy={busy} disabled={!messages.length} onClick={saveGif}>
          {t.share.gif}
        </Button>
      </div>
      <Note icon={Info}>
        <p>{t.share.private}</p>
      </Note>
    </Dialog>
  );
}
