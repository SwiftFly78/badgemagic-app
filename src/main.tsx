import "@fontsource-variable/rubik/wght.css";
import "./ui/styles/tokens.css";
import "./ui/styles/base.css";
import "./ui/styles/controls.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyLanguage } from "./i18n";
import { applyTheme, onLaunch, startWorker, watchInstall } from "./platform/app";
import { loadLibrary } from "./storage/library";
import { useSettings } from "./storage/settings";
import { App } from "./ui/app";
import { receiveFiles } from "./ui/share/receive";

// The keyboard of iPhones covers the page instead of making it smaller.
const { visualViewport } = window;
visualViewport?.addEventListener("resize", () => {
  document.documentElement.style.setProperty("--height", `${visualViewport.height}px`);
});

watchInstall();
applyTheme(useSettings.getState().theme);
const library = loadLibrary();
onLaunch((files) => void library.then(() => receiveFiles(files)));
await applyLanguage();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void startWorker();
