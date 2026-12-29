import { CircleAlert, FolderOpen, Info, ScanQrCode } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { findCode } from "~/core/exchange";
import { useText } from "~/i18n";
import { BADGE_TYPES, IMAGE_TYPES, pickFiles } from "~/platform/files";
import { readQr } from "~/platform/scanner";
import { Button } from "../parts/button";
import { Note } from "../parts/controls";
import { Dialog } from "../parts/dialog";
import { receiveCode, receiveFiles } from "./receive";
import "./share.css";

const LOOK_MS = 200;

function Camera({ onText }: { onText: (text: string) => boolean }) {
  const t = useText();
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<"camera" | "foreign">();
  const found = useRef(onText);
  found.current = onText;

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const look = async () => {
      const text = await readQr(video.current!).catch(() => undefined);
      if (stopped) return;
      if (text && found.current(text)) return;
      if (text) setProblem("foreign");
      timer = setTimeout(look, LOOK_MS);
    };
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (stopped) return;
        video.current!.srcObject = stream;
        await video.current!.play();
        await look();
      } catch {
        if (!stopped) setProblem("camera");
      } finally {
        if (stopped) stopAll();
      }
    };
    const stopAll = () => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stopAll();
    };
  }, []);

  if (problem === "camera")
    return (
      <Note icon={CircleAlert} tone="warn">
        <p>{t.import.noCamera}</p>
      </Note>
    );
  return (
    <div className="camera">
      <video ref={video} muted playsInline />
      <p role="status">{problem ? t.import.foreign : t.import.aim}</p>
    </div>
  );
}

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const t = useText();
  const [scanning, setScanning] = useState(false);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(false);

  const open = (event: FormEvent) => {
    event.preventDefault();
    if (receiveCode(text)) onClose();
    else setWrong(true);
  };
  const choose = async () => {
    const files = await pickFiles(`${BADGE_TYPES},${IMAGE_TYPES}`, true);
    if (!files.length) return;
    onClose();
    await receiveFiles(files);
  };

  return (
    <Dialog title={t.import.title} onClose={onClose}>
      {scanning && (
        <Camera
          onText={(found) => {
            if (!findCode(found)) return false;
            onClose();
            return receiveCode(found);
          }}
        />
      )}
      <div className="buttons">
        <Button look="primary" icon={FolderOpen} onClick={choose}>
          {t.import.files}
        </Button>
        {!scanning && "mediaDevices" in navigator && (
          <Button icon={ScanQrCode} onClick={() => setScanning(true)}>
            {t.import.scan}
          </Button>
        )}
      </div>
      {!scanning && (
        <Note icon={Info}>
          <p>{t.import.filesHint}</p>
        </Note>
      )}
      <form className="field" onSubmit={open}>
        <label htmlFor="import-link">{t.import.link}</label>
        <div className="import__link">
          <input
            id="import-link"
            className="input"
            autoComplete="off"
            placeholder="https://"
            aria-invalid={wrong}
            aria-describedby={wrong ? "import-wrong" : undefined}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setWrong(false);
            }}
          />
          <Button type="submit" disabled={!text.trim()}>
            {t.import.open}
          </Button>
        </div>
        {wrong && (
          <p id="import-wrong" className="error">
            {t.import.noLink}
          </p>
        )}
      </form>
    </Dialog>
  );
}
