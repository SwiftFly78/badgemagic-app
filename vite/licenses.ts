import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const FILE = "licenses.txt";
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").trimEnd();

/** Vite lists the licenses of the packages, this puts those of the app itself in front. */
export function ownLicenses(): Plugin {
  return {
    name: "own-licenses",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const file = bundle[FILE];
        if (file?.type !== "asset") throw new Error(`${FILE} is missing`);
        file.source = [
          "# Badge Magic (AGPL-3.0-only)",
          read("LICENSE"),
          "# Parts of the original app and the open firmware by FOSSASIA (Apache-2.0)",
          read("LICENSES/Apache-2.0.txt"),
          file.source,
        ].join("\n\n");
      },
    },
  };
}
