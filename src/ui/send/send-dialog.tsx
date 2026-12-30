import { Bluetooth, Cable, CircleCheck } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { COLS } from "~/core/bitmap";
import type { Badge } from "~/core/message";
import { drawStep, posterStep } from "~/core/player";
import { chooseBadge } from "~/device/bluetooth";
import { connect, lastBadge } from "~/device/session";
import { getSupport } from "~/device/support";
import { chooseUsbBadge, hasOpenFirmware, knownUsbBadge, sendByUsb } from "~/device/usb";
import { awake } from "~/device/wait";
import { percent, useText } from "~/i18n";
import { type Connection, changeSettings, useSettings } from "~/storage/settings";
import { NoConnection } from "../device/no-connection";
import { PinForm } from "../device/pin-form";
import { ProblemNote, type Trouble, troubleOf } from "../device/problem";
import { Steps } from "../device/steps";
import { transferOf } from "../device/transfer";
import { Button } from "../parts/button";
import { Choice, Note } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { LedDisplay } from "../parts/led-display";
import { previewsOf } from "../preview";
import "../device/device.css";

type Stage =
  | { kind: "ready"; trouble?: Trouble }
  | { kind: "waiting"; name: string }
  | { kind: "sending"; done: number }
  | { kind: "pin"; again: boolean; answer: (pin: string) => void }
  | { kind: "done" };

const BEAM = 0x7ff;

/** The picture appears on the display while it is transferred. */
function revealed(picture: Uint16Array, done: number): Uint16Array {
  const edge = Math.round(done * COLS);
  return picture.map((column, x) => (x < edge ? column : x === edge ? BEAM : 0));
}

export function SendDialog({ badge, onClose }: { badge: Badge; onClose: () => void }) {
  const t = useText();
  const support = useMemo(getSupport, []);
  const wanted = useSettings((settings) => settings.connection);
  const [stage, setStage] = useState<Stage>({ kind: "ready" });
  const work = useRef<AbortController>(undefined);
  const messages = useMemo(() => previewsOf(badge.messages), [badge.messages]);
  const poster = useMemo(() => {
    const [first] = messages;
    return first ? drawStep(first, posterStep(first)) : new Uint16Array(COLS);
  }, [messages]);

  const usable = [support.bluetooth && "bluetooth", support.usb && "usb"].filter(
    (entry): entry is Connection => !!entry,
  );
  const connection = usable.includes(wanted) ? wanted : usable[0];

  /** Runs one attempt. Closing the dialog or a new attempt stops it. */
  const attempt = async (run: (signal: AbortSignal) => Promise<void>) => {
    work.current?.abort();
    const controller = new AbortController();
    work.current = controller;
    const { signal } = controller;
    try {
      await awake(() => run(signal));
      if (!signal.aborted) setStage({ kind: "done" });
    } catch (error) {
      if (signal.aborted) return;
      setStage({ kind: "ready", trouble: troubleOf(error) });
    }
  };
  const onProgress = (done: number) => setStage({ kind: "sending", done });

  const sendTo = (device: BluetoothDevice) =>
    attempt(async (signal) => {
      setStage({ kind: "waiting", name: device.name ?? "" });
      const link = await connect(device, signal);
      const bytes = transferOf(badge, link.details.open, link.details.version);
      setStage({ kind: "sending", done: 0 });
      try {
        await link.upload(bytes, {
          signal,
          onProgress,
          askPin: (again, stop) =>
            new Promise((resolve, reject) => {
              stop.addEventListener("abort", () => reject(stop.reason), { once: true });
              const answer = (pin: string) => {
                setStage({ kind: "sending", done: 0 });
                resolve(pin);
              };
              setStage({ kind: "pin", again, answer });
            }),
        });
      } finally {
        link.close();
      }
    });
  const sendOver = (device: HIDDevice) =>
    attempt(async (signal) => {
      const bytes = transferOf(badge, hasOpenFirmware(device));
      setStage({ kind: "sending", done: 0 });
      await sendByUsb(device, bytes, { signal, onProgress });
    });

  const choose = async () => {
    try {
      if (connection === "usb") await sendOver(await chooseUsbBadge());
      else await sendTo(await chooseBadge());
    } catch (error) {
      setStage({ kind: "ready", trouble: troubleOf(error) });
    }
  };

  // A badge that was used before needs no question.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the way of sending changes
  useEffect(() => {
    let current = true;
    const start = async () => {
      if (connection === "usb") {
        const device = await knownUsbBadge();
        if (device && current) await sendOver(device);
      } else if (connection) {
        const device = await lastBadge();
        if (device && current) await sendTo(device);
      }
    };
    void start();
    return () => {
      current = false;
      work.current?.abort();
    };
  }, [connection]);

  const close = () => {
    work.current?.abort();
    onClose();
  };
  const again = () => void lastBadge().then((device) => (device ? sendTo(device) : choose()));

  let content: ReactNode;
  if (!connection) content = <NoConnection badge={badge} />;
  else if (stage.kind === "done")
    content = (
      <>
        <Note icon={CircleCheck} tone="ok">
          <strong>{t.send.done}</strong>
          <p>{t.send.doneHint}</p>
        </Note>
        <div className="dialog__actions">
          <Button look="primary" onClick={close}>
            {t.done}
          </Button>
        </div>
      </>
    );
  else if (stage.kind === "sending") {
    const done = Math.round(stage.done * 100);
    content = (
      <>
        <div className="progress">
          <span>
            {t.send.sending} <b className="numbers">{percent(done)}</b>
          </span>
          <progress aria-label={t.send.sending} value={done} max={100} />
          <p className="hint">{t.send.stayClose}</p>
        </div>
        <div className="dialog__actions">
          <Button onClick={close}>{t.cancel}</Button>
        </div>
      </>
    );
  } else if (stage.kind === "pin")
    content = <PinForm again={stage.again} onAnswer={stage.answer} onCancel={close} />;
  else {
    const waiting = stage.kind === "waiting";
    const trouble = stage.kind === "ready" ? stage.trouble : undefined;
    content = (
      <>
        {trouble && trouble !== "cancelled" && <ProblemNote trouble={trouble} />}
        {!waiting && usable.length > 1 && (
          <Choice
            label={t.send.way}
            value={connection}
            options={[
              { value: "bluetooth", label: "Bluetooth", icon: Bluetooth },
              { value: "usb", label: t.send.cable, icon: Cable },
            ]}
            onChange={(value) => {
              setStage({ kind: "ready" });
              changeSettings({ connection: value });
            }}
          />
        )}
        {connection === "usb" ? (
          <Steps items={[t.send.plug, t.send.pickPort]} />
        ) : (
          <Steps items={[t.send.switchOn, t.send.press, waiting ? null : t.send.pick]} />
        )}
        {trouble === "cancelled" && connection === "bluetooth" && (
          <div className="section hint">
            <p>{t.send.notListed}</p>
            <p>{t.send.menu}</p>
          </div>
        )}
        {waiting && (
          <p className="waiting" role="status">
            <span className="waiting__light" />
            {t.send.waiting(stage.name)}
          </p>
        )}
        <div className="dialog__actions">
          {waiting ? (
            <>
              <Button onClick={() => choose()}>{t.send.other}</Button>
              <Button onClick={close}>{t.cancel}</Button>
            </>
          ) : trouble && trouble !== "cancelled" && connection === "bluetooth" ? (
            <>
              <Button onClick={choose}>{t.send.other}</Button>
              <Button look="primary" onClick={again}>
                {t.retry}
              </Button>
            </>
          ) : (
            <Button look="primary" onClick={choose}>
              {t.send.choose}
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <Dialog title={t.send.title} onClose={close} locked={stage.kind === "sending"}>
      <div className="case">
        <LedDisplay
          messages={messages}
          playing={stage.kind === "done"}
          still={
            stage.kind === "sending"
              ? revealed(poster, stage.done)
              : stage.kind === "done"
                ? undefined
                : poster
          }
        />
      </div>
      {content}
    </Dialog>
  );
}
