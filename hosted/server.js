import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { server as local, files } from "../server.js";
import { googleFlow } from "./google.js";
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
  .replace(
    "</header>",
    '<button id="shared">Shared groups</button></header><link rel="stylesheet" href="/shared.css">',
  )
  .replace('id="new">New group', 'id="new">New private group')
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

  ["/app.webmanifest", ["application/manifest+json", JSON.stringify(manifest)]],
  ["/sw.js", [js, retired]],
]);

function googleHeaders(res) {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'",
  );
}

export function hosted({
  file,
  origin,
  trustCloudflare = false,
  signup = true,
  notices,
  enabled = true,
  passwords = true,
  googleClient = "",
  verifyIdentity,
}) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "127.0.0.1"))
  )
    throw Error("Set a valid HTTPS origin without a trailing slash");
  if (
    enabled &&
    googleClient &&
    !/^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(googleClient)
  )
    throw Error("Invalid Google Web client ID");
  const google =
    enabled && googleClient ? googleFlow(googleClient, verifyIdentity) : null;
  const auth =
    enabled && (passwords || google)
      ? accounts(file, origin, { google, signup, passwords })
      : null;
  const landing = auth
    ? demoPage
    : page.replace(
        "  <main>",
        "  <main><small>Local demo · Use fictional data only. Saves stay in this browser.</small>",
      );
  const worker = Buffer.concat([
    Buffer.from(auth ? "/* accounts */\n" : "/* demo only */\n"),
    files.get("/sw.js"),
  ]);
  const googleScript = read("identity.js");

  const login = read("login.html")
    .toString()
    .replace(/<form method="post">[\s\S]*?<p class="demo">/, (block) =>
      passwords ? block : '<p class="demo">',
    )
    .replace(
      "<html ",
      google
        ? `<html data-client="${googleClient}" data-action="login" `
        : "<html ",
    )
    .replace(
      "<!--provider-->",
      google
        ? `
      <div id="google" aria-label="Continue with Google"></div>
      <p id="identity-error" role="alert"></p>
      ${passwords ? '<p class="separator">or use your password</p>' : signup ? "" : "<p>Registration is closed.</p>"}
      <script type="module" src="/identity.js"></script>`
        : "",
    )
    .replace(
      "<!--privacy-->",
      google
        ? `
      <details class="privacy">
        <summary>Privacy and account linking</summary>
        <p>Google receives a request when this page loads. Cuadra stores your Google account identifier. The server operator can read saved journals. Use fictional details during the preview.</p>
        ${signup ? "<p>First time signing in with Google? You’ll get a new journal.</p>" : ""}
        ${passwords ? "<p>Already have a journal? Sign in with your password first and choose Account → Link Google account to keep your entries together.</p>" : ""}
      </details>`
        : "",
    )
    .replace(
      '<script type="module" src="/login.js"></script>',
      passwords ? '<script type="module" src="/login.js"></script>' : "",
    )
    .replace("data-signup", signup ? "data-signup" : "data-closed")
    .replace(
      "<!--licenses-->",
      notices ? ' · <a href="/notices.txt">Licenses</a>' : "",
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
      if (!auth && ["/", "/index.html"].includes(path))
        return redirect("/demo/");
      if (
        !auth &&
        (path.startsWith("/api/") ||
          ["/app", "/account.js", "/login.js", "/login.css"].includes(path))
      )
        return res.writeHead(404).end();
      if (!passwords && path === "/login.js") return res.writeHead(404).end();
      if (!google && path.startsWith("/api/google/"))
        return res.writeHead(404).end();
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
      if (auth && path === "/shared.js") return send(js, read("shared.js"));
      if (auth && path === "/shared.css")
        return send("text/css", read("shared.css"));
      if (auth && path === "/join")
        return send(
          html,
          '<!doctype html><html lang="en"><meta charset="utf-8"><title>Cuadra · Invitation</title><p>Opening invitation…</p><script type="module" src="/join.js"></script></html>',
        );
      if (auth && path === "/join.js") return send(js, read("join.js"));
      if (auth && path === "/privacy") return send(html, read("privacy.html"));
      if (auth && passwords && path === "/recover")
        return send(html, read("recover.html"));
      if (auth && passwords && path === "/recover.js")
        return send(js, read("recover.js"));
      if (path === "/demo/") return send(html, landing);
      if (path === "/demo/sw.js") return send(js, worker);
      if (google && path === "/identity.js") return send(js, googleScript);
      if (google && path === "/google/login") return redirect("/");
      if (google && ["/google/link", "/google/delete"].includes(path)) {
        const action = path.split("/").pop();
        if (!auth.session(req)) return redirect("/");
        const title = {
          link: "Link your Google account",
          delete: "Confirm account deletion",
        }[action];
        const note = {
          link: "Choose the Google account you want to use for this journal.",
          delete:
            "Choose the linked Google account to permanently delete this journal and account.",
        }[action];
        googleHeaders(res);
        return send(
          html,
          `<!doctype html><html lang="en" data-client="${googleClient}" data-action="${action}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cuadra · ${title}</title><link rel="stylesheet" href="/login.css">
        <header><strong>◩ Cuadra</strong><a href="/">Back to Cuadra</a></header><section class="card identity"><h2>${title}</h2><p>${note}</p><div id="google"></div><p id="identity-error" role="alert"></p><p>Cuadra stores your Google account identifier. The server operator can read saved journals. Use fictional details during the preview.</p><a href="/">Cancel</a></section><script type="module" src="/identity.js"></script></html>`,
        );
      }
      if (path === "/demo") return redirect("/demo/");
      if (path === "/index.html") return redirect("/");
      if (path === "/") {
        if (auth.session(req)) return redirect("/app");
        if (google) googleHeaders(res);
        return send(html, login);
      }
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
  if (auth) server.on("close", auth.close);
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const port = Number(process.env.PORT || 4174);
  const file = resolve(process.env.CUADRA_DB || "data/cuadra.sqlite");
  const enabled = process.env.CUADRA_ACCOUNTS !== "off";
  if (enabled) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const origin = process.env.CUADRA_ORIGIN || "http://127.0.0.1:" + port;
  const notices = process.env.CUADRA_NOTICES
    ? readFileSync(process.env.CUADRA_NOTICES)
    : undefined;
  hosted({
    file,
    origin,
    notices,
    enabled,
    passwords: process.env.CUADRA_PASSWORD !== "off",
    googleClient:
      process.env.CUADRA_GOOGLE === "off"
        ? ""
        : process.env.CUADRA_GOOGLE_CLIENT_ID?.trim(),
    trustCloudflare: process.env.CUADRA_PROXY === "cloudflare",
    signup: process.env.CUADRA_SIGNUP !== "closed",
  }).listen(port, "127.0.0.1", () =>
    console.log("Cuadra listening on loopback port " + port),
  );
}
