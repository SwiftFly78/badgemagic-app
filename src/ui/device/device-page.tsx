import {
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bluetooth,
  Cable,
  CircleAlert,
  CloudDownload,
  Power,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type BadgeLink, chooseBadge } from "~/device/bluetooth";
import { connect, disconnect, lastBadge, setMirroring, useSession } from "~/device/session";
import { getSupport } from "~/device/support";
import { percent, useText } from "~/i18n";
import { Button } from "../parts/button";
import { Choice, Note, Toggle } from "../parts/controls";
import { LedDisplay } from "../parts/led-display";
import { tell } from "../parts/toast";
import { Page } from "../shell";
import { NoConnection } from "./no-connection";
import { LinuxRule, ProblemNote, type Trouble, troubleOf } from "./problem";
import { BLUETOOTH, Steps } from "./steps";
import { UpdateDialog } from "./update-dialog";
import "./device.css";

const FIRMWARE_PAGE = "https://github.com/fossasia/badgemagic-firmware";
const NAME_BYTES = 20;

const SYMBOL = (() => {
  const columns = new Uint16Array(44);
  columns.set(BLUETOOTH.columns, 18);
  return columns;
})();

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="row">
      <div>
        {label}
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

function BadgeSettings({
  link,
  onTrouble,
}: {
  link: BadgeLink;
  onTrouble: (trouble: Trouble | undefined) => void;
}) {
  const t = useText();
  const mirroring = useSession((session) => session.mirroring);
  const [name, setName] = useState(link.details.name);
  const [brightness, setBrightness] = useState("");
  const [reachable, setReachable] = useState("");

  const run = async (work: () => Promise<void>, quiet = false) => {
    onTrouble(undefined);
    try {
      await work();
      if (!quiet) tell(t.device.saved);
      return true;
    } catch (error) {
      onTrouble(troubleOf(error));
      return false;
    }
  };
  const rename = (event: FormEvent) => {
    event.preventDefault();
    void run(() => link.rename(name.trim()));
  };
  const tooLong = new TextEncoder().encode(name.trim()).length > NAME_BYTES;

  return (
    <section className="section">
      <h2>{t.device.settings}</h2>
      <div className="rows">
        <Toggle
          label={t.device.live}
          hint={t.device.liveHint}
          checked={mirroring}
          onChange={(on) => void run(() => setMirroring(on), true)}
        />
        <Row label={t.device.brightness}>
          <Choice
            label={t.device.brightness}
            value={brightness}
            options={["0", "1", "2", "3"].map((value) => ({
              value,
              label: percent(25 * (Number(value) + 1)),
            }))}
            onChange={async (value) => {
              setBrightness(value);
              if (!(await run(() => link.setBrightness(Number(value))))) setBrightness("");
            }}
          />
        </Row>
        <Row label={t.device.reachable} hint={t.device.reachableHint}>
          <Choice
            label={t.device.reachable}
            value={reachable}
            options={[
              { value: "on", label: t.device.on },
              { value: "off", label: t.device.off },
            ]}
            onChange={async (value) => {
              setReachable(value);
              if (!(await run(() => link.setAlwaysReachable(value === "on")))) setReachable("");
            }}
          />
        </Row>
        <form className="row" onSubmit={rename}>
          <label htmlFor="badge-name">
            {t.device.name}
            <small>{t.device.nameHint}</small>
          </label>
          <div className="row__field">
            <input
              id="badge-name"
              className="input"
              maxLength={NAME_BYTES}
              aria-invalid={tooLong}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" disabled={!name.trim() || tooLong}>
              {t.device.save}
            </Button>
          </div>
        </form>
      </div>
      <p className="hint">{t.device.settingsHint}</p>
      <div className="buttons">
        <Button icon={RotateCw} onClick={() => run(() => link.restart(), true)}>
          {t.device.restart}
        </Button>
        <Button icon={Power} onClick={() => run(() => link.powerOff(), true)}>
          {t.device.powerOff}
        </Button>
        <Button icon={RotateCcw} onClick={() => run(() => link.resetSettings())}>
          {t.device.reset}
        </Button>
      </div>
    </section>
  );
}

function Status({ link }: { link: BadgeLink }) {
  const t = useText();
  const { name, battery, open, version } = link.details;
  const Battery =
    battery === undefined || battery > 60 ? BatteryFull : battery > 20 ? BatteryMedium : BatteryLow;
  return (
    <div className="status">
      <h2>{name || t.device.title}</h2>
      <p>{open ? t.device.open(version ?? "") : t.device.original}</p>
      {battery !== undefined && (
        <p className="status__battery">
          <Battery /> {t.device.battery(percent(battery))}
        </p>
      )}
      <div className="buttons">
        <Button onClick={disconnect}>{t.device.disconnect}</Button>
      </div>
    </div>
  );
}

function Connect() {
  const t = useText();
  const [waiting, setWaiting] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<Trouble>();
  const work = useRef<AbortController>(undefined);

  useEffect(() => () => work.current?.abort(), []);

  const start = async (find: () => Promise<BluetoothDevice>) => {
    work.current?.abort();
    const controller = new AbortController();
    work.current = controller;
    setTrouble(undefined);
    try {
      const device = await find();
      setWaiting(device.name ?? "");
      await connect(device, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setTrouble(troubleOf(error));
    }
    if (work.current === controller) setWaiting(null);
  };
  const again = () => start(async () => (await lastBadge()) ?? chooseBadge());

  return (
    <div className="section">
      {trouble && trouble !== "cancelled" && <ProblemNote trouble={trouble} />}
      <Steps items={[t.send.switchOn, t.send.press, waiting === null ? t.send.pick : null]} />
      {trouble === "cancelled" && (
        <div className="section hint">
          <p>{t.send.notListed}</p>
          <p>{t.send.menu}</p>
        </div>
      )}
      {waiting !== null && (
        <p className="waiting" role="status">
          <span className="waiting__light" />
          {t.send.waiting(waiting)}
        </p>
      )}
      <div className="buttons">
        {waiting !== null ? (
          <Button onClick={() => work.current?.abort()}>{t.cancel}</Button>
        ) : (
          <>
            <Button look="primary" icon={Bluetooth} onClick={() => start(chooseBadge)}>
              {t.device.connect}
            </Button>
            {trouble && trouble !== "cancelled" && <Button onClick={again}>{t.retry}</Button>}
          </>
        )}
      </div>
    </div>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="question">
      <summary>{title}</summary>
      {children}
    </details>
  );
}

export function DevicePage() {
  const t = useText();
  const support = useMemo(getSupport, []);
  const link = useSession((session) => session.link);
  const [trouble, setTrouble] = useState<Trouble>();
  const [updating, setUpdating] = useState<"air" | "cable" | null>(null);
  const { questions } = t.device;
  // The connection ends when the update is done, the dialog still needs to say so.
  const updated = useRef(link);
  if (link) updated.current = link;

  return (
    <Page
      title={t.device.title}
      band={
        <div className="device">
          <div className="case">
            <LedDisplay messages={[]} playing={false} still={SYMBOL} />
          </div>
          {link ? <Status link={link} /> : <p className="device__intro">{t.device.intro}</p>}
        </div>
      }
    >
      {trouble && <ProblemNote trouble={trouble} />}
      {!support.bluetooth ? (
        <section className="section">
          <NoConnection />
        </section>
      ) : !link ? (
        <Connect />
      ) : link.details.open ? (
        <BadgeSettings link={link} onTrouble={setTrouble} />
      ) : (
        <Note icon={CircleAlert}>
          <p>{t.device.originalHint}</p>
        </Note>
      )}

      <section className="section">
        <h2>{t.device.firmware}</h2>
        <p>
          {t.device.firmwareHint} <a href={FIRMWARE_PAGE}>{t.device.firmwareLink}</a>
        </p>
        <div className="buttons">
          {link?.details.updatable && (
            <Button icon={CloudDownload} onClick={() => setUpdating("air")}>
              {t.device.updateAir}
            </Button>
          )}
          {support.flashing && (
            <Button icon={Cable} onClick={() => setUpdating("cable")}>
              {t.device.updateCable}
            </Button>
          )}
        </div>
        {!support.flashing && <p className="hint">{t.device.noCable}</p>}
      </section>

      <section className="section">
        <h2>{t.device.help}</h2>
        <div>
          <Question title={questions.which.title}>
            <p>{questions.which.text}</p>
          </Question>
          <Question title={questions.missing.title}>
            <p>{questions.missing.text}</p>
            <p>{t.send.menu}</p>
          </Question>
          <Question title={questions.iphone.title}>
            <p>
              {questions.iphone.text} <a href="https://bluefy.app/">bluefy.app</a>
            </p>
          </Question>
          {support.system === "linux" && (
            <Question title={questions.linux.title}>
              <LinuxRule />
            </Question>
          )}
        </div>
      </section>

      {updating && (
        <UpdateDialog
          link={updating === "air" ? updated.current : undefined}
          onClose={() => setUpdating(null)}
        />
      )}
    </Page>
  );
}
