import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { server as local, files } from "../server.js";
import { accounts } from "./accounts.js";

const read = (name) => readFileSync(new URL(name, import.meta.url));
const page = files.get("/index.html").toString();
const manifest = JSON.parse(files.get("/app.webmanifest"));
Object.assign(manifest, {
  id: "/demo/",
  name: "Cuadra demo",
  start_url: "/demo/",
  scope: "/demo/",
  shortcuts: [{ name: "Add a transaction", url: "/demo/#add" }],
});
delete manifest.share_target;
const retired = `self.addEventListener("install", e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e=>e.waitUntil((async()=>{
 for (const k of await caches.keys()) if(k.startsWith("cuadra-shell-")) await caches.delete(k);
 await self.registration.unregister();
})()));`;
const accountPage = page
  .replace("<html ", "<html data-account ")
  .replace(/<link rel="manifest"[^>]*>/, "")
  .replace(
    "<header>",
    '<p id="connecting" role="status">Opening your journal…</p><div id="workspace" hidden><header>',
  )
  .replace('<script type="module"', '</div><script type="module"')
  .replace(
    /<span id="offline"[\s\S]*?<\/footer>/,
    '<span id="sync" role="status"></span> · Online preview · Cuadra never moves money.</footer>',
  )
  .replace(
    '<button id="storage">Save on device</button>',
    '<button id="storage">Account</button><button id="logout">Sign out</button>',
  )
  .replace(
    '<p id="storage-error" role="status"></p>',
    '<p id="storage-error" role="status"></p><button id="retry" hidden>Retry save</button>',
  );
const demoPage = page
  .replace(
    "<header>",
    '<header><a href="/" class="home-link">Back to Cuadra</a>',
  )
  .replace(
    "  <main>",
    "  <main><small>Demo · Use fictional data only. Local saves stay separate from your account.</small>",
  );
const js = "text/javascript",
  html = "text/html";
const assets = new Map([
  ["/login.js", [js, read("login.js")]],
  ["/account.js", [js, read("account.js")]],
  ["/login.css", ["text/css", read("login.css")]],
  ["/demo/", [html, demoPage]],
  ["/app.webmanifest", ["application/manifest+json", JSON.stringify(manifest)]],
  ["/sw.js", [js, retired]],
  ["/demo/sw.js", [js, files.get("/sw.js")]],
]);

export function hosted({
  file,
  origin,
  trustCloudflare = false,
  signup = true,
  notices,
}) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "127.0.0.1"))
  )
    throw Error("Set a valid HTTPS origin without a trailing slash");
  const auth = accounts(file, origin);
  const login = read("login.html")
    .toString()
    .replace("data-signup", signup ? "data-signup" : "data-closed")
    .replace(
      "<!--licenses-->",
      notices ? '<a href="/notices.txt">Licenses</a>' : "",
    );
  const server = createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    const redirect = (target) => res.writeHead(303, { Location: target }).end();
    const send = (type, body) =>
      res
        .writeHead(200, { "Content-Type": type + "; charset=utf-8" })
        .end(req.method === "HEAD" ? undefined : body);
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    );
    if (
      ![url.host, "127.0.0.1:" + req.socket.localPort].includes(
        req.headers.host,
      )
    )
      return res.writeHead(404).end();
    if (
      req.headers["x-forwarded-proto"] === "http" &&
      url.protocol === "https:"
    )
      return redirect(origin + "/");
    if (url.protocol === "https:")
      res.setHeader("Strict-Transport-Security", "max-age=86400");
    try {
      if (path.startsWith("/api/")) {
        res.setHeader("Content-Type", "application/json");
        if (!trustCloudflare) delete req.headers["cf-connecting-ip"];
        if (path === "/api/signup" && !signup)
          return res.writeHead(403).end("{}");
        await auth.api(req, res, path);
        return;
      }
      if (!["GET", "HEAD"].includes(req.method))
        return res.writeHead(405).end();
      if (path === "/demo") return redirect("/demo/");
      if (path === "/index.html") return redirect("/");
      if (path === "/")
        return auth.session(req) ? redirect("/app") : send(html, login);
      if (path === "/app")
        return auth.session(req) ? send(html, accountPage) : redirect("/");
      if (path === "/notices.txt" && notices)
        return send("text/plain", notices);
      if (assets.has(path)) return send(...assets.get(path));
      // Delegate only the static allowlist, retaining the individual worker policies.
      req.headers.host = "127.0.0.1:" + req.socket.localPort;
      local.emit("request", req, res);
    } catch (err) {
      if (!res.headersSent)
        res.writeHead(Number.isInteger(err.status) ? err.status : 500);
      res.end("{}");
    }
  });
  server.on("close", auth.close);
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const port = Number(process.env.PORT || 4174);
  const file = resolve(process.env.CUADRA_DB || "data/cuadra.sqlite");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const origin = process.env.CUADRA_ORIGIN || "http://127.0.0.1:" + port;
  const notices = process.env.CUADRA_NOTICES
    ? readFileSync(process.env.CUADRA_NOTICES)
    : undefined;
  hosted({
    file,
    origin,
    notices,
    trustCloudflare: process.env.CUADRA_PROXY === "cloudflare",
    signup: process.env.CUADRA_SIGNUP !== "closed",
  }).listen(port, "127.0.0.1", () =>
    console.log("Cuadra listening on loopback port " + port),
  );
}
