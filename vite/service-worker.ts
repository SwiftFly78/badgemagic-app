import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";

const ENTRY = "src/sw.ts";
/** Only needed to install the app. */
const SKIPPED = /\.map$|^screenshots\/|^sw\.js$|^index\.html$/;

/** Builds the service worker with the list of all files it has to keep. */
export function serviceWorker(): Plugin {
  let publicDir = "";
  return {
    name: "service-worker",
    apply: "build",
    enforce: "post",
    config: () => ({
      build: {
        rolldownOptions: {
          input: { index: "index.html", sw: ENTRY },
          output: {
            entryFileNames: ({ name }) => (name === "sw" ? "sw.js" : "assets/[name]-[hash].js"),
          },
        },
      },
    }),
    configResolved: (config) => {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const worker = bundle["sw.js"];
        if (worker?.type !== "chunk") return;
        const built = Object.keys(bundle);
        const fixed = readdirSync(publicDir, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => `${entry.parentPath}/${entry.name}`.slice(publicDir.length + 1));
        const files = [...built, ...fixed].filter((name) => !SKIPPED.test(name)).sort();
        const hash = createHash("sha256").update(worker.code);
        for (const name of built)
          if (/\.(html|txt)$/.test(name)) {
            const file = bundle[name];
            if (file?.type === "asset") hash.update(file.source);
          }
        for (const name of files) hash.update(name);
        for (const name of fixed) hash.update(readFileSync(`${publicDir}/${name}`));
        worker.code = worker.code
          .replace("__FILES__", JSON.stringify(["./", ...files]))
          .replace("__VERSION__", JSON.stringify(hash.digest("hex").slice(0, 12)));
      },
    },
  };
}
