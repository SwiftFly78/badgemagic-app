import { CircleAlert, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { TooLargeError } from "~/core/encode";
import { BadgeError, type Problem } from "~/device/errors";
import { getSupport } from "~/device/support";
import { useText } from "~/i18n";
import { SOURCE } from "~/platform/source";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { tell } from "../parts/toast";

export type Trouble = Problem | "too-large" | "unknown";

export function troubleOf(error: unknown): Trouble {
  if (error instanceof BadgeError) return error.problem;
  if (error instanceof TooLargeError) return "too-large";
  console.error(error);
  return "unknown";
}

const USB_IDS = [
  ["0416", "5020"],
  ["4348", "55e0"],
  ["1a86", "55e0"],
  ["1a86", "fe10"],
];

/** Lets everyone who is logged in use the badge, for sending and for updates. */
const LINUX_RULE = `sudo tee /etc/udev/rules.d/70-led-badge.rules <<'END'
${USB_IDS.map(
  ([vendor, product]) =>
    `SUBSYSTEMS=="usb", ATTRS{idVendor}=="${vendor}", ATTRS{idProduct}=="${product}", TAG+="uaccess"`,
).join("\n")}
END
sudo udevadm control --reload && sudo udevadm trigger`;

const CHROME_OS = /CrOS/.test(navigator.userAgent);
/** With the script it takes about 12 seconds. */
const HINT_MS = 20_000;
const LINUX_HELPER = "tools/linux-bluetooth.py";
const GET_LINUX_HELPER = `curl -fLO ${SOURCE}/raw/HEAD/${LINUX_HELPER}
python3 linux-bluetooth.py`;

/** Text to paste somewhere else, like a command. */
export function Snippet({ text }: { text: string }) {
  const t = useText();
  return (
    <div className="snippet">
      <pre>{text}</pre>
      <Button
        icon={Copy}
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => tell(t.copied),
            () => {},
          )
        }
      >
        {t.copy}
      </Button>
    </div>
  );
}

export function LinuxRule() {
  const t = useText();
  return (
    <>
      <p>{t.problems.linuxRule}</p>
      <Snippet text={LINUX_RULE} />
    </>
  );
}

/** Linux never finishes connecting when the first answer of the badge gets lost. */
function LinuxHelper() {
  const t = useText();
  return (
    <>
      <p>{t.problems.linuxHelper}</p>
      <Snippet text={GET_LINUX_HELPER} />
      <p>
        <a href={`${SOURCE}/blob/HEAD/${LINUX_HELPER}`}>{t.problems.linuxHelperLink}</a>
      </p>
    </>
  );
}

const helperHelps = () => getSupport().system === "linux" && !CHROME_OS;

/** Shows that the app keeps trying, and what may help when that takes long. */
export function Waiting({ name }: { name: string }) {
  const t = useText();
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), HINT_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <p className="waiting" role="status">
        <span className="waiting__light" />
        {t.send.waiting(name)}
      </p>
      {long && helperHelps() && <LinuxHelper />}
    </>
  );
}

/** Says what went wrong and what can be done. */
export function ProblemNote({ trouble, children }: { trouble: Trouble; children?: ReactNode }) {
  const t = useText();
  const { title, help } = t.problems[trouble];
  const needsRule = trouble === "no-access" && getSupport().system === "linux";
  return (
    <>
      <Note icon={CircleAlert} tone="danger">
        <strong>{title}</strong>
        <p>{help}</p>
        {children}
      </Note>
      {needsRule && <LinuxRule />}
      {trouble === "unreachable" && helperHelps() && <LinuxHelper />}
    </>
  );
}
