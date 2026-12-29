// Change this cache name whenever a shell asset changes. Old tabs finish on the old worker.
importScripts("/reader-pack.js");
const hostedDemo = self.location.pathname === "/demo/sw.js";
const cacheName =
  (hostedDemo ? "cuadra-demo-0.14.0-5-" : "cuadra-shell-0.14.0-5-") +
  self.cuadraReaderFiles.length;
const assets = [
  ...(hostedDemo ? ["/demo/"] : ["/", "/index.html"]),
  "/app.js",
  "/categories.js",
  "/category-list.js",
  "/calendar.js",
  "/schedules.js",
  "/detection.js",
  "/planning.js",
  "/html.js",
  "/repayments.js",
  "/dashboard.js",
  "/engine.js",
  "/money.js",
  "/exchange.js",
  "/daily-rate.js",
  "/rate-worker.js",
  "/rate-input.js",
  "/replay.js",
  "/journal.js",
  "/storage.js",
  "/offline.js",
  "/style.css",
  "/A.svg",
  "/B.svg",
  "/C.svg",
  "/D.svg",
  "/E.svg",
  "/imports.js",
  "/bank.js",
  "/drafts.js",
  "/sync.js",
  "/capture.js",
  "/inbox.js",
  "/inbox-example.js",
  "/inbox.css",
  "/reader.js",
  "/upload.js",
  "/receipt.js",
  "/reader-pack.js",
  "/reader-worker.js",
  ...self.cuadraReaderFiles,
  "/app.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (
          key.startsWith(hostedDemo ? "cuadra-demo-" : "cuadra-shell-") &&
          key !== cacheName
        )
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

// A shared image lives only in memory, for one pickup. The URL contains no receipt data.
const inbox = new Map();
async function receive(request) {
  let token = "unavailable";
  try {
    const files = (await request.formData()).getAll("receipt");
    if (
      files.length === 1 &&
      files[0] instanceof File &&
      files[0].size <= 8 * 1024 * 1024
    ) {
      token = crypto.randomUUID();
      inbox.set(token, files[0]);
      setTimeout(() => inbox.delete(token), 60000);
    }
  } catch {
    // Invalid or interrupted share. Let the user choose a file in the app instead.
  }
  return Response.redirect(
    new URL("/#receipt-" + token, self.location.origin),
    303,
  );
}
self.addEventListener("message", (event) => {
  if (
    event.origin !== self.location.origin ||
    !event.ports[0] ||
    !event.data?.pickup
  )
    return;
  const token = event.data.pickup;
  event.ports[0].postMessage(inbox.get(token) || null);
  inbox.delete(token);
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith(receive(request));
    return;
  }
  if (request.method !== "GET" || url.search || !assets.includes(url.pathname))
    return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(
        async (cache) => (await cache.match(url.pathname)) || fetch(request),
      ),
  );
});
