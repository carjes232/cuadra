import { test } from "node:test";
import assert from "node:assert/strict";
import { get } from "node:http";
import { server } from "../server.js";

test("loopback serves only static demo files by GET and HEAD", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const page = await fetch(origin + "/?view=demo");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(
    page.headers.get("Content-Security-Policy"),
    /connect-src 'none'/,
  );
  assert.match(await page.text(), /<title>Cuadra/);
  const manifest = await fetch(origin + "/app.webmanifest");
  assert.equal(
    manifest.headers.get("content-type"),
    "application/manifest+json; charset=utf-8",
  );
  const app = await manifest.json();
  assert.equal(app.start_url, "/");
  assert.equal(app.display, "standalone");
  assert.equal(app.share_target.action, "/share");
  for (const icon of app.icons) {
    const response = await fetch(origin + icon.src);
    assert.equal(response.headers.get("content-type"), "image/png");
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(
      icon.sizes,
      [png.readUInt32BE(16), png.readUInt32BE(20)].join("x"),
    );
  }
  assert.match(
    (await fetch(origin + "/sw.js")).headers.get("content-security-policy"),
    /connect-src 'self'/,
  );
  const workerPolicy = (await fetch(origin + "/rate-worker.js")).headers.get(
    "content-security-policy",
  );
  assert.match(
    workerPolicy,
    /connect-src https:\/\/api\.frankfurter\.dev\/v2\/rate\/;/,
  );
  assert.doesNotMatch(workerPolicy, /unsafe-eval/);
  for (const path of ["/", "/sw.js", "/reader-worker.js", "/daily-rate.js"]) {
    const response = await fetch(origin + path);
    assert.doesNotMatch(
      response.headers.get("content-security-policy"),
      /https:/,
    );
  }
  assert.equal(
    (await fetch(origin + "/share", { method: "POST" })).status,
    405,
  );
  const head = await fetch(origin + "/app.js", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal((await fetch(origin, { method: "POST" })).status, 405);
  for (const path of [
    "/package.json",
    "/mcp.js",
    "/.git/config",
    "/README.md",
  ]) {
    assert.equal((await fetch(origin + path)).status, 404);
  }
  const status = await new Promise((resolve, reject) => {
    get(origin, { headers: { Host: "invalid.example" } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on("error", reject);
  });
  assert.equal(status, 404);
});

test("only the reader worker can compile Wasm, only fixed local assets are served", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const request = (path) => fetch(origin + path, { method: "HEAD" });
  for (const path of ["/", "/reader.js", "/reader-core.js", "/sw.js"]) {
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.doesNotMatch(
      response.headers.get("content-security-policy"),
      /unsafe-eval/,
    );
  }
  const worker = await request("/reader-worker.js");
  const policy = worker.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(policy, /connect-src 'self'/);
  assert.equal(
    (await request("/reader-core.wasm")).headers.get("content-type"),
    "application/wasm",
  );
  assert.equal(
    (await request("/reader-english.bin")).headers.get("content-encoding"),
    "gzip",
  );
  assert.equal(
    (await request("/reader-spanish.bin")).headers.get("content-encoding"),
    "gzip",
  );
  for (const path of [
    "/node_modules/tesseract.js-core/package.json",
    "/reader-worker.wasm",
    "/examples/receipt.png",
  ])
    assert.equal((await request(path)).status, 404);
});
