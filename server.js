import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const files = new Map(
  [
    "index.html",
    "app.js",
    "style.css",
    "engine.js",
    "replay.js",
    "A.svg",
    "B.svg",
  ].map((name) => [
    "/" + name,
    readFileSync(new URL("./web/" + name, import.meta.url)),
  ]),
);
export const server = createServer((req, res) => {
  const host = "127.0.0.1:" + server.address().port;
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
  res.writeHead(200, {
    "Content-Type":
      {
        html: "text/html",
        js: "text/javascript",
        css: "text/css",
        svg: "image/svg+xml",
      }[path.split(".").pop()] + "; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    "Cache-Control": "no-store",
  });
  res.end(req.method === "HEAD" ? undefined : files.get(path));
});
if (process.argv[1] === fileURLToPath(import.meta.url))
  server.listen(4173, "127.0.0.1", () =>
    console.log("Open http://127.0.0.1:4173"),
  );
