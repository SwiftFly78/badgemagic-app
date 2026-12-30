import { create } from "zustand";
import type { Theme } from "~/storage/settings";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface LaunchParams {
  files: readonly FileSystemFileHandle[];
}

interface AppState {
  installed: boolean;
  /** Only there when the browser offers it. */
  install?: () => Promise<void>;
  /** A new version waits, this starts it. */
  update?: () => void;
}

const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches ||
  !!(navigator as { standalone?: boolean }).standalone;

export const useApp = create<AppState>(() => ({ installed: isInstalled() }));

const { setState } = useApp;
const HOUR = 3_600_000;

/** Has to run before the browser offers the installation. */
export function watchInstall(): void {
  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    const offer = event as InstallEvent;
    const install = async () => {
      await offer.prompt();
      const { outcome } = await offer.userChoice;
      setState({ install: undefined, installed: outcome === "accepted" });
    };
    setState({ install });
  });
  addEventListener("appinstalled", () => setState({ install: undefined, installed: true }));
}

/** Makes the app work offline and notices new versions. */
export async function startWorker(): Promise<void> {
  const { serviceWorker } = navigator;
  if (!serviceWorker || !import.meta.env.PROD) return;
  /** The first worker takes over a page that is new enough. */
  let outdated = !!serviceWorker.controller;
  serviceWorker.addEventListener("controllerchange", () => {
    if (outdated) location.reload();
    outdated = true;
  });

  const registration = await serviceWorker.register("./sw.js").catch(() => undefined);
  if (!registration) return;
  const offer = (worker: ServiceWorker | null) => {
    const { active } = registration;
    if (!worker || !active || active === worker) return;
    const update = () => {
      outdated = true;
      worker.postMessage("use-now");
    };
    setState({ update });
  };
  offer(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") offer(worker);
    });
  });
  let checked = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - checked < HOUR) return;
    checked = Date.now();
    void registration.update().catch(() => {});
  });
}

/** Files opened with the installed app. */
export function onLaunch(take: (files: File[]) => void): void {
  const { launchQueue } = globalThis as {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
  };
  launchQueue?.setConsumer(async ({ files }) => {
    if (files.length) take(await Promise.all(files.map((file) => file.getFile())));
  });
}

/** What another app has shared with this one, see src/sw.ts. */
export async function takeShared(): Promise<{ files: File[]; text?: string }> {
  const cache = await globalThis.caches?.open("shared");
  const files: File[] = [];
  let text: string | undefined;
  for (const request of (await cache?.keys()) ?? []) {
    const response = await cache!.match(request);
    await cache!.delete(request);
    const [, name = ""] = /shared\/\d+\/(.*)$/.exec(request.url) ?? [];
    if (request.url.endsWith("/shared/text")) text = await response?.text();
    else if (response) {
      const blob = await response.blob();
      files.push(new File([blob], decodeURIComponent(name), { type: blob.type }));
    }
  }
  return { files, text };
}

const BAND = { light: "#1745c2", dark: "#0c1e5d" };

export function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]"))
    meta.content =
      BAND[theme === "system" ? (meta.media.includes("dark") ? "dark" : "light") : theme];
}
