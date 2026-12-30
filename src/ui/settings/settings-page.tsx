import { DatabaseBackup, Download, FolderInput, MonitorDown, ShieldCheck } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { BRIGHTNESS, type Brightness } from "~/core/encode";
import { writePackage } from "~/core/exchange";
import { getSupport } from "~/device/support";
import { LANGUAGE_NAMES, percent, useText } from "~/i18n";
import { useApp } from "~/platform/app";
import { BADGE_TYPES, fileName, pickFiles, saveFile } from "~/platform/files";
import { useLibrary } from "~/storage/library";
import {
  changeSettings,
  FIRMWARES,
  LANGUAGES,
  type Language,
  LED_COLORS,
  THEMES,
  useSettings,
} from "~/storage/settings";
import { KeysDialog } from "../draw/keys-dialog";
import { Button } from "../parts/button";
import { Choice } from "../parts/controls";
import { LED_HEX } from "../parts/leds";
import { tell } from "../parts/toast";
import { titleOf } from "../preview";
import { receiveFiles } from "../share/receive";
import { Page } from "../shell";
import "../device/device.css";
import "./settings.css";

const SOURCE = import.meta.env.VITE_REPOSITORY ?? "https://github.com/SwiftFly78/badgemagic-app";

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

function saveBackup(name: string): void {
  const { badges, cliparts } = useLibrary.getState();
  const named = badges.map((badge) => ({ name: titleOf(badge), messages: badge.messages }));
  const day = new Date().toISOString().slice(0, 10);
  saveFile(
    new Blob([JSON.stringify(writePackage(named, cliparts))], { type: "application/json" }),
    fileName(`${name} ${day}`, "json"),
  );
}

function Protection() {
  const t = useText().settings;
  const [kept, setKept] = useState<boolean>();
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setKept);
  }, []);
  if (kept === undefined) return null;
  return (
    <Row label={t.keep} hint={t.keepHint}>
      {kept ? (
        <p className="settled">
          <ShieldCheck /> {t.kept}
        </p>
      ) : (
        <Button
          icon={ShieldCheck}
          onClick={async () => {
            const done = await navigator.storage.persist();
            setKept(done);
            if (!done) tell(t.notKept);
          }}
        >
          {t.protect}
        </Button>
      )}
    </Row>
  );
}

function Install() {
  const t = useText().settings;
  const { install, installed } = useApp();
  if (installed)
    return (
      <Row label={t.install} hint={t.installHint}>
        <p className="settled">
          <MonitorDown /> {t.installed}
        </p>
      </Row>
    );
  if (install)
    return (
      <Row label={t.install} hint={t.installHint}>
        <Button look="primary" icon={Download} onClick={install}>
          {t.install}
        </Button>
      </Row>
    );
  return (
    <Row label={t.install} hint={t.installHint}>
      <p className="hint">{getSupport().system === "ios" ? t.installIos : t.installOther}</p>
    </Row>
  );
}

export function SettingsPage() {
  const text = useText();
  const t = text.settings;
  const { language, theme, led, firmware, brightness } = useSettings();
  const [keys, setKeys] = useState(false);

  return (
    <Page title={t.title}>
      <section className="section">
        <h2>{t.look}</h2>
        <div className="rows">
          <div className="row">
            <label htmlFor="language">{t.language}</label>
            <select
              id="language"
              className="input select"
              value={language ?? ""}
              onChange={(event) =>
                changeSettings({ language: (event.target.value || null) as Language | null })
              }
            >
              <option value="">{t.browserLanguage}</option>
              {LANGUAGES.map((entry) => (
                <option key={entry} value={entry} lang={entry}>
                  {LANGUAGE_NAMES[entry]}
                </option>
              ))}
            </select>
          </div>
          <Row label={t.theme}>
            <Choice
              label={t.theme}
              value={theme}
              options={THEMES.map((value) => ({ value, label: t.themes[value] }))}
              onChange={(value) => changeSettings({ theme: value })}
            />
          </Row>
          <Row label={t.led} hint={t.ledHint}>
            <fieldset className="lights" aria-label={t.led}>
              {LED_COLORS.map((color) => (
                <label key={color} title={t.leds[color]}>
                  <input
                    type="radio"
                    name="led"
                    aria-label={t.leds[color]}
                    checked={led === color}
                    onChange={() => changeSettings({ led: color })}
                  />
                  <span style={{ background: LED_HEX[color] }} />
                </label>
              ))}
            </fieldset>
          </Row>
        </div>
      </section>

      <section className="section">
        <h2>{t.sending}</h2>
        <div className="rows">
          <Row label={t.firmware} hint={t.firmwareHint}>
            <Choice
              label={t.firmware}
              value={firmware}
              options={FIRMWARES.map((value) => ({ value, label: t.firmwares[value] }))}
              onChange={(value) => changeSettings({ firmware: value })}
            />
          </Row>
          <Row label={t.brightness} hint={t.brightnessHint}>
            <Choice
              label={t.brightness}
              value={`${brightness}`}
              options={BRIGHTNESS.map((value) => ({ value: `${value}`, label: percent(value) }))}
              onChange={(value) => changeSettings({ brightness: Number(value) as Brightness })}
            />
          </Row>
        </div>
      </section>

      <section className="section">
        <h2>{t.data}</h2>
        <p className="hint">{t.dataHint}</p>
        <div className="buttons">
          <Button icon={DatabaseBackup} onClick={() => saveBackup(t.backupName)}>
            {t.backup}
          </Button>
          <Button
            icon={FolderInput}
            onClick={async () => {
              const files = await pickFiles(BADGE_TYPES, true);
              if (files.length) await receiveFiles(files);
            }}
          >
            {t.restore}
          </Button>
        </div>
        <div className="rows">
          <Protection />
        </div>
      </section>

      <section className="section">
        <h2>{t.app}</h2>
        <div className="rows">
          <Install />
          <Row label={t.keys}>
            <div>
              <Button onClick={() => setKeys(true)}>{t.show}</Button>
            </div>
          </Row>
        </div>
        <p className="links">
          <a href={SOURCE}>{t.source}</a>
          <a href="./licenses.txt">{t.licenses}</a>
          <span>{t.version(__APP_VERSION__)}</span>
        </p>
      </section>
      {keys && <KeysDialog animated onClose={() => setKeys(false)} />}
    </Page>
  );
}
