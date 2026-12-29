import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { serviceWorker } from "./build/service-worker.ts";
import info from "./package.json" with { type: "json" };

export default defineConfig({
  // Works in any folder, so every fork can be published on GitHub Pages as it is.
  base: "./",
  plugins: [react(), serviceWorker()],
  resolve: { alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) } },
  define: { __APP_VERSION__: JSON.stringify(info.version) },
  build: {
    target: "es2023",
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    license: { fileName: "licenses.txt" },
  },
});
