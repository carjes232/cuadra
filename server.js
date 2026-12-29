import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
export const files = new Map(
  [
    "index.html",
    "app.js",
    "categories.js",
    "category-list.js",
    "calendar.js",
    "schedules.js",
    "detection.js",
    "planning.js",
    "html.js",
    "repayments.js",
    "dashboard.js",
    "style.css",
    "engine.js",
    "money.js",
    "exchange.js",
    "daily-rate.js",
    "rate-worker.js",
    "rate-input.js",
    "replay.js",
    "journal.js",
    "storage.js",
    "offline.js",
    "sw.js",
    "app.webmanifest",
    "icon-192.png",
    "icon-512.png",
    "A.svg",
    "B.svg",
    "C.svg",
    "D.svg",
    "E.svg",
    "imports.js",
    "bank.js",
    "drafts.js",
    "sync.js",
    "capture.js",
    "inbox.js",
    "inbox-example.js",
    "inbox.css",
    "upload.js",
    "receipt.js",
    "reader.js",
    "reader-worker.js",
  ].map((name) => [
    "/" + name,
    readFileSync(new URL("./web/" + name, import.meta.url)),
  ]),
);
// Only these installed files can be served. Keep manual entry available
// even when someone starts a source checkout before installing dependencies.
const tools = {
  "/reader-core.js": "tesseract.js-core/tesseract-core-lstm.js",
  "/reader-core.wasm": "tesseract.js-core/tesseract-core-lstm.wasm",
  "/reader-english.bin":
    "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "/reader-spanish.bin":
    "@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
};
const installed = (path) => new URL("./node_modules/" + path, import.meta.url);
const ready = Object.values(tools).every((path) => existsSync(installed(path)));
if (ready) {
  for (const [route, path] of Object.entries(tools))
    files.set(route, readFileSync(installed(path)));
}
files.set(
  "/reader-pack.js",
  Buffer.from(
    "self.cuadraReaderFiles = " +
      JSON.stringify(ready ? Object.keys(tools) : []) +
      ";",
  ),
);
export const server = createServer((req, res) => {
  const host = "127.0.0.1:" + req.socket.localPort;
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.headers.host !== host)
    return res
      .writeHead(404, { "Content-Type": "text/plain" })
      .end("Open http://" + host + "/");
  if (req.method !== "GET" && req.method !== "HEAD")
    return res.writeHead(405, { Allow: "GET, HEAD" }).end();
  const [resource] = req.url.split("?");
  const path = resource === "/" ? "/index.html" : resource;
  if (!files.has(path)) return res.writeHead(404).end();
  if (path.endsWith(".bin")) res.setHeader("Content-Encoding", "gzip");
  const reader = path === "/reader-worker.js";
  const connections =
    path === "/rate-worker.js"
      ? "https://api.frankfurter.dev/v2/rate/"
      : path === "/sw.js" || reader
        ? "'self'"
        : "'none'";
  res.writeHead(200, {
    "Content-Type":
      {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        svg: "image/svg+xml",
        png: "image/png",
        wasm: "application/wasm",
        bin: "application/octet-stream",
        webmanifest: "application/manifest+json",
      }[path.split(".").pop()] +
      (/\.(png|wasm|bin)$/.test(path) ? "" : "; charset=utf-8"),
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' blob:; worker-src 'self'; connect-src " +
      connections +
      (reader ? "; script-src 'self' 'wasm-unsafe-eval'" : "") +
      "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store, no-transform",
  });
  res.end(req.method === "HEAD" ? undefined : files.get(path));
});
if (process.argv[1] === fileURLToPath(import.meta.url))
  server.listen(4173, "127.0.0.1", () =>
    console.log("Open http://127.0.0.1:4173"),
  );
