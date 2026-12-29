import "@fontsource-variable/rubik/wght.css";
import "./ui/styles/tokens.css";
import "./ui/styles/base.css";
import "./ui/styles/controls.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyLanguage } from "./i18n";
import { loadLibrary } from "./storage/library";
import { App } from "./ui/app";

// The keyboard of iPhones covers the page instead of making it smaller.
const { visualViewport } = window;
visualViewport?.addEventListener("resize", () => {
  document.documentElement.style.setProperty("--height", `${visualViewport.height}px`);
});

void loadLibrary();
await applyLanguage();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
