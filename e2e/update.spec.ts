import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { expect, test } from "./app";

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};
const NEWS = "A new version is ready.";

let server: Server;
let address: string;
/** Whether the server has a newer version of the app. */
let newer: boolean;

test.beforeEach(async () => {
  newer = false;
  server = createServer(async ({ url = "/" }, response) => {
    const path = new URL(url, "http://localhost").pathname.replace(/\/$/, "/index.html");
    let content: Buffer | string = await readFile(`dist${path}`).catch(() => "");
    if (newer && path === "/sw.js")
      content = String(content).replace(/"[0-9a-f]{12}"/, '"000000000002"');
    if (newer && path === "/index.html")
      content = String(content).replace("<head>", '<head><meta name="newer">');
    response.writeHead(content ? 200 : 404, { "content-type": TYPES[extname(path)] ?? "" });
    response.end(content);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}/`;
});

test.afterEach(() => {
  server.closeAllConnections();
  server.close();
});

test("offers a new version and starts it", async ({ page }) => {
  await page.goto(address);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  newer = true;
  await page.reload();
  await expect(page.getByText(NEWS)).toBeVisible();
  await expect(page.locator("meta[name=newer]")).not.toBeAttached();
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.locator("meta[name=newer]")).toBeAttached();
  await expect(page.getByRole("textbox")).toBeVisible();
  await expect(page.getByText(NEWS)).toBeHidden();
});

test("does not mention versions on the first visit", async ({ page }) => {
  // Browsers may put the first worker in charge before they report that it is installed.
  await page.addInitScript(() => {
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = function (...parameters) {
      Object.defineProperty(this, "controller", { value: {} });
      return register.apply(this, parameters);
    };
  });
  await page.goto(address);
  await page.evaluate(async () => !!(await navigator.serviceWorker.ready));
  await page.waitForTimeout(500);
  await expect(page.getByText(NEWS)).toBeHidden();
});
