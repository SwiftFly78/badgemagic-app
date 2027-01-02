// Draws all app icons into public/. Usage: node tools/build-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const BAND = "#1745c2";
const HEART = [
  "...........",
  "...##.##...",
  "..#######..",
  "..#######..",
  "..#######..",
  "...#####...",
  "....###....",
  ".....#.....",
  "...........",
];
const PITCH = 32;

function badge({ off, on, panel, strap, clip }) {
  const width = HEART[0].length * PITCH + 40;
  const height = HEART.length * PITCH + 24;
  const left = 256 - width / 2;
  const top = 148;
  const dots = HEART.flatMap((row, y) =>
    [...row].map((cell, x) => {
      const fill = cell === "#" ? on : off;
      if (!fill) return "";
      const cx = left + 20 + (x + 0.5) * PITCH;
      const cy = top + 12 + (y + 0.5) * PITCH;
      return `<circle cx="${cx}" cy="${cy}" r="${cell === "#" ? 13 : 10}" fill="${fill}"/>`;
    }),
  ).join("");
  return `<path d="M64 -192 L236 112 M448 -192 L276 112" stroke="${strap}" stroke-width="30" fill="none"/>
<rect x="216" y="88" width="80" height="76" rx="18" fill="${clip}"/>
<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="52" fill="${panel}"/>${dots}`;
}

const colors = { off: "#30333f", on: "#ff4a3d", panel: "#111217", strap: "#7f9ff5", clip: "#fff" };
const svg = (content, extra = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${extra}${content}</svg>\n`;
const scaled = (factor, content) =>
  `<g transform="translate(${256 * (1 - factor)} ${256 * (1 - factor)}) scale(${factor})">${content}</g>`;

const rounded = svg(
  `<clipPath id="a"><rect width="512" height="512" rx="116"/></clipPath><g clip-path="url(#a)"><rect width="512" height="512" fill="${BAND}"/>${badge(colors)}</g>`,
);
const full = svg(scaled(0.88, badge(colors)), `<rect width="512" height="512" fill="${BAND}"/>`);
const maskable = svg(
  scaled(0.74, badge(colors)),
  `<rect width="512" height="512" fill="${BAND}"/>`,
);
const mono = svg(
  scaled(
    0.74,
    `<mask id="m"><rect x="-200" y="-200" width="912" height="912" fill="#fff"/>${badge({ on: "#000", panel: "#fff", strap: "#fff", clip: "#fff" })}</mask><g mask="url(#m)">${badge({ panel: "#fff", strap: "#fff", clip: "#fff" })}</g>`,
  ),
);

const out = new URL("../public/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
writeFileSync(`${out}icon.svg`, rounded);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
});
const page = await browser.newPage();
for (const [name, source, size] of [
  ["icon-192", rounded, 192],
  ["icon-512", rounded, 512],
  ["icon-180", full, 180],
  ["icon-maskable-512", maskable, 512],
  ["icon-monochrome-512", mono, 512],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  );
  await page.screenshot({ path: `${out}${name}.png`, omitBackground: true });
}
await browser.close();
