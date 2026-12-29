import { CircleCheck, FileCode, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { BadgeLink } from "~/device/bluetooth";
import { BadgeError } from "~/device/errors";
import { type Connector, downloadFirmware, inspectFirmware } from "~/device/firmware";
import { chooseBootloader, flash } from "~/device/flasher";
import { getSupport } from "~/device/support";
import { awake } from "~/device/wait";
import { useText } from "~/i18n";
import { pickFiles } from "~/platform/files";
import { Button } from "../parts/button";
import { Choice, Note } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { LinuxRule, ProblemNote, type Trouble, troubleOf } from "./problem";
import { Steps } from "./steps";

type Stage =
  | { kind: "start"; trouble?: Trouble }
  | { kind: "cable"; image: Uint8Array<ArrayBuffer>; trouble?: Trouble }
  | { kind: "loading" }
  | { kind: "writing"; done: number }
  | { kind: "done" };

interface Props {
  /** With a connection the update is wireless, otherwise it needs a cable. */
  link?: BadgeLink;
  onClose: () => void;
}

export function UpdateDialog({ link, onClose }: Props) {
  const t = useText();
  const known = link?.details.connector;
  const [stage, setStage] = useState<Stage>({ kind: "start" });
  const [accepted, setAccepted] = useState(!!link);
  const [connector, setConnector] = useState<Connector>(known ?? "usb-c");
  const [keys, setKeys] = useState<2 | 4>(2);
  const [file, setFile] = useState<File | null>(null);
  const work = useRef(new AbortController());

  useEffect(() => {
    const controller = new AbortController();
    work.current = controller;
    return () => controller.abort();
  }, []);

  const guard = async (run: (signal: AbortSignal) => Promise<void>, back: Stage) => {
    const { signal } = work.current;
    try {
      await run(signal);
    } catch (error) {
      if (signal.aborted) return;
      const trouble = troubleOf(error);
      setStage(
        trouble === "cancelled"
          ? back
          : ({ ...back, trouble } as Extract<Stage, { trouble?: Trouble }>),
      );
    }
  };
  const onProgress = (done: number) => setStage({ kind: "writing", done });

  const load = async (kind: "full" | "A" | "B", signal: AbortSignal) => {
    if (!file) return (await downloadFirmware(connector, keys, kind, signal)).bytes;
    const image = inspectFirmware(new Uint8Array(await file.arrayBuffer()));
    if (image.kind !== kind || (known && image.connector !== known))
      throw new BadgeError("wrong-file");
    return image.bytes;
  };

  const updateByAir = () =>
    guard(
      (signal) =>
        awake(async () => {
          setStage({ kind: "loading" });
          const target = (await link!.runningSlot()) === "A" ? "B" : "A";
          const image = await load(target, signal);
          setStage({ kind: "writing", done: 0 });
          await link!.update(image, target, { signal, onProgress });
          setStage({ kind: "done" });
        }),
      { kind: "start" },
    );
  const prepareCable = () =>
    guard(
      async (signal) => {
        setStage({ kind: "loading" });
        setStage({ kind: "cable", image: await load("full", signal) });
      },
      { kind: "start" },
    );
  const updateByCable = (image: Uint8Array<ArrayBuffer>) =>
    guard(
      async (signal) => {
        const device = await chooseBootloader();
        await awake(async () => {
          setStage({ kind: "writing", done: 0 });
          await flash(device, image, { signal, onProgress });
        });
        setStage({ kind: "done" });
      },
      { kind: "cable", image },
    );

  let content: ReactNode;
  if (stage.kind === "done")
    content = (
      <>
        <Note icon={CircleCheck} tone="ok">
          <strong>{t.update.done}</strong>
          <p>{link ? t.update.doneAir : t.update.doneHint}</p>
        </Note>
        <div className="dialog__actions">
          <Button look="primary" onClick={onClose}>
            {t.done}
          </Button>
        </div>
      </>
    );
  else if (stage.kind === "loading" || stage.kind === "writing") {
    const percent = stage.kind === "writing" ? Math.round(stage.done * 100) : undefined;
    const label =
      percent === undefined
        ? t.update.loading
        : !link && percent >= 50
          ? t.update.checking
          : t.update.writing;
    content = (
      <div className="progress">
        <span>
          {label} {percent !== undefined && <b className="numbers">{percent} %</b>}
        </span>
        <progress aria-label={label} value={percent} max={100} />
        <p className="hint">{link ? t.update.leaveAir : t.update.leave}</p>
      </div>
    );
  } else if (stage.kind === "cable")
    content = (
      <>
        {stage.trouble && <ProblemNote trouble={stage.trouble} />}
        <Steps items={t.update.steps} />
        {!stage.trouble && getSupport().system === "linux" && (
          <details className="question">
            <summary>{t.device.questions.linux.title}</summary>
            <LinuxRule />
          </details>
        )}
        <div className="dialog__actions">
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button look="primary" onClick={() => updateByCable(stage.image)}>
            {t.update.choose}
          </Button>
        </div>
      </>
    );
  else
    content = (
      <>
        {stage.trouble && <ProblemNote trouble={stage.trouble} />}
        {link ? (
          <p>{t.update.airHint}</p>
        ) : (
          <Note icon={TriangleAlert} tone="warn">
            <strong>{t.update.warning}</strong>
            <ul className="bullets">
              {t.update.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
            <label className="check">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
              />
              {t.update.accept}
            </label>
          </Note>
        )}
        {file ? (
          <p>{t.update.file(file.name)}</p>
        ) : (
          <>
            {!known && (
              <div className="field">
                <span>{t.update.connector}</span>
                <Choice
                  label={t.update.connector}
                  value={connector}
                  options={[
                    { value: "usb-c", label: t.update.usbC },
                    { value: "micro-b", label: t.update.microB },
                  ]}
                  onChange={setConnector}
                />
              </div>
            )}
            <div className="field">
              <span>{t.update.keys}</span>
              <Choice
                label={t.update.keys}
                value={`${keys}`}
                options={[
                  { value: "2", label: t.update.keyCount(2) },
                  { value: "4", label: t.update.keyCount(4) },
                ]}
                onChange={(value) => setKeys(value === "2" ? 2 : 4)}
              />
              <p className="hint">{t.update.keysHint}</p>
            </div>
          </>
        )}
        <div className="dialog__actions">
          <Button
            look="plain"
            icon={FileCode}
            onClick={async () => setFile((await pickFiles(".bin"))[0] ?? null)}
          >
            {t.update.ownFile}
          </Button>
          <Button look="primary" disabled={!accepted} onClick={link ? updateByAir : prepareCable}>
            {t.update.next}
          </Button>
        </div>
      </>
    );

  return (
    <Dialog
      title={link ? t.update.titleAir : t.update.title}
      onClose={onClose}
      locked={stage.kind === "writing"}
    >
      {content}
    </Dialog>
  );
}
