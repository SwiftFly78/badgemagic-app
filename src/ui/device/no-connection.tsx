import { BluetoothOff, Link } from "lucide-react";
import type { Badge } from "~/core/message";
import { getSupport } from "~/device/support";
import { useText } from "~/i18n";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { tell } from "../parts/toast";
import { linkTo } from "../share/link";
import { Snippet } from "./problem";

export const BLUEFY = "https://bluefy.app/";
const CHROME_FLAG = "chrome://flags/#enable-web-bluetooth";

/** Explains how to get a browser that can talk to a badge. */
export function NoConnection({ badge }: { badge?: Badge }) {
  const t = useText();
  const { system } = getSupport();
  const needsFlag = system === "linux" && "chrome" in window;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(await linkTo(badge));
      tell(t.share.copied);
    } catch {
      tell(t.share.notCopied);
    }
  };
  return (
    <>
      <Note icon={BluetoothOff} tone="warn">
        <strong>{t.support.title}</strong>
        {system === "ios" ? (
          <p>
            {t.support.ios} <a href={BLUEFY}>bluefy.app</a>
          </p>
        ) : needsFlag ? (
          <p>{t.support.linux}</p>
        ) : system === "android" ? (
          <p>{t.support.android}</p>
        ) : (
          <p>{t.support.desktop}</p>
        )}
      </Note>
      {needsFlag ? (
        <Snippet text={CHROME_FLAG} />
      ) : (
        <>
          <p>{badge ? t.support.takeAlong : t.support.openThere}</p>
          <div className="buttons">
            <Button icon={Link} onClick={copy}>
              {t.share.copyLink}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
