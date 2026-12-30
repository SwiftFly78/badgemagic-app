/** Filled in by vite/service-worker.ts. */
declare const __FILES__: string[];
declare const __VERSION__: string;

const worker = self as unknown as ServiceWorkerGlobalScope;
const PREFIX = "badgemagic-";
const CACHE = `${PREFIX}${__VERSION__}`;
/** Keeps what other apps have shared until the page picks it up. */
const SHARED = "shared";

worker.addEventListener("install", (event) => {
  const keep = async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(__FILES__.map((file) => new Request(file, { cache: "reload" })));
  };
  event.waitUntil(keep());
});

worker.addEventListener("activate", (event) => {
  const clean = async () => {
    for (const name of await caches.keys())
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await worker.clients.claim();
  };
  event.waitUntil(clean());
});

worker.addEventListener("message", ({ data }) => {
  if (data === "use-now") void worker.skipWaiting();
});

async function takeShared(request: Request): Promise<Response> {
  const cache = await caches.open(SHARED);
  for (const old of await cache.keys()) await cache.delete(old);
  const form = await request.formData();
  const files = form.getAll("files").filter((entry) => entry instanceof File);
  for (const [i, file] of files.entries())
    await cache.put(
      `./shared/${i}/${encodeURIComponent(file.name)}`,
      new Response(file, { headers: { "content-type": file.type } }),
    );
  const text = ["url", "text"]
    .map((name) => form.get(name))
    .find((value) => typeof value === "string" && value);
  if (!files.length && typeof text === "string")
    await cache.put("./shared/text", new Response(text));
  return Response.redirect("./#/shared", 303);
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === "POST" && url.pathname.endsWith("/share")) {
    event.respondWith(takeShared(request));
    return;
  }
  if (request.method !== "GET") return;
  const find = async () => {
    const cache = await caches.open(CACHE);
    const look = (wanted: Request | string) =>
      cache.match(wanted, { ignoreSearch: true, ignoreVary: true });
    const page = request.mode === "navigate" ? look("./") : undefined;
    return (await look(request)) ?? (await page) ?? fetch(request);
  };
  event.respondWith(find());
});
