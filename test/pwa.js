import assert from "node:assert/strict";
import { chromium } from "playwright";
import { server } from "../server.js";
import { storageKey } from "../web/journal.js";

const errors = [];
const unexpected = [];
const allowed = new Set([
  "/",
  "/index.html",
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
  "/journal.js",
  "/storage.js",
  "/replay.js",
  "/offline.js",
  "/sw.js",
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
  "/reader-core.js",
  "/reader-core.wasm",
  "/reader-english.bin",
  "/reader-spanish.bin",
  "/app.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
]);
server.on("request", (req) => {
  if (req.method !== "GET" || !allowed.has(req.url))
    unexpected.push(req.method + " " + req.url);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let context;
try {
  // An isolated temporary profile allows the browser to check installability.
  context = await chromium.launchPersistentContext("", {
    channel: process.env.BROWSER_CHANNEL || undefined,
    viewport: { width: 320, height: 568 },
  });
  context.setDefaultTimeout(5000);
  context.on("page", (page) =>
    page.on("pageerror", (error) => errors.push(error.message)),
  );
  context.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol !== "blob:" && url.origin !== origin)
      unexpected.push(url.origin);
  });
  let page = await context.newPage();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.locator('[name="' + name + '"]');
  const check = async (selector, expected) =>
    assert.equal(await page.locator(selector).innerText(), expected, selector);
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("dialog[open]")].every(
            (d) => d.scrollWidth <= d.clientWidth,
          ),
      ),
      "Narrow layout fits",
    );
  const readSave = () =>
    page.evaluate((key) => localStorage.getItem(key), storageKey);
  async function transaction(label, value, type = "1") {
    await click("+ Add transaction");
    await field("label").fill(label);
    await field("sign").selectOption(type);
    await field("amount").fill(value);
    if (type !== "income") await field("category").selectOption("Food");
    await click("Confirm & post");
  }
  await page.goto(origin);
  await page.getByText("Ready offline", { exact: true }).waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  // The standalone headless shell can test offline behavior but lacks the install UI.
  if (process.env.BROWSER_CHANNEL) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    const manifest = await cdp.send("Page.getAppManifest");
    assert.equal(manifest.errors.filter((e) => e.critical).length, 0);
    assert.equal(JSON.parse(manifest.data).name, "Cuadra");
    const { installabilityErrors } = await cdp.send(
      "Page.getInstallabilityErrors",
    );
    assert.deepEqual(installabilityErrors, []);
  }
  assert.ok(
    await page
      .locator("#add")
      .evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight),
  );
  await check("h1", "My spending");
  await fits();
  await transaction("Unsaved", "2");
  assert.equal(await readSave(), null);
  await page.reload();
  await check("#spent", "$0.00");
  await click("Save on device");
  await click("Enable saving");
  await transaction("Pay", "250", "income");
  await transaction("Dinner", "90");
  await click("Set monthly budget");
  await field("limit").fill("60");
  await click("Save budget");
  await check(".budget span", "$30.00 over · $60.00 budget");
  await check("#spent", "$90.00");
  await check("#income", "$250.00");
  await click("New group");
  await field("title").fill("Weekend");
  await field("people").fill("Person 1, Person 2, Person 3");
  await click("Create group");
  await click("Include my share");
  await field("me").selectOption("0");
  await click("Save choice");
  await page.locator("#ledger").selectOption("0");
  const dinner = page.locator("article").filter({ hasText: "Dinner" });
  const move = async () => {
    await dinner.getByRole("button", { name: "Edit" }).click();
    await field("destination").selectOption("1");
    assert.equal(await field("payer").inputValue(), "0");
    await fits();
  };
  await move();
  await click("Cancel");
  await check("#spent", "$90.00");
  await move();
  await click("Confirm edit");
  await check("#spent", "$30.00");
  await check(".budget span", "$30.00 left · $60.00 budget");
  await check("#paid", "$90.00");
  assert.equal(await dinner.count(), 1);
  await click("View group");
  await click("Settle up");
  assert.equal(
    await page.locator("article strong", { hasText: /^\$30\.00$/ }).count(),
    2,
  );
  await page.locator("#ledger").selectOption("0");
  await transaction("Partial refund", "5", "-1");
  await check("#spent", "$25.00");
  await check("#paid", "$85.00");
  await check("#income", "$250.00");
  await fits();
  const before = await readSave();
  await click("Load example");
  await click("Open example");
  await click("Review (7)");
  await page.locator("summary").click();
  const png = await page
    .locator("section img")
    .first()
    .screenshot({ animations: "disabled" });
  const image = {
    name: "fictional-example.png",
    mimeType: "image/png",
    buffer: png,
  };
  const row = (id) =>
    page.locator("article").filter({ hasText: id + " · 09:15" });
  await row("A2").getByRole("button", { name: "Skip" }).click();
  await click("Confirm skip");
  await row("B1").getByRole("button", { name: "Review" }).click();
  await click("Confirm & post");
  await click("Undo skip · A2");
  assert.match(await row("A2").innerText(), /B1 · already posted/);
  assert.equal(await readSave(), before);
  await page.locator("#ledger").selectOption("0");
  const pick = async (file) => {
    const chooser = page.waitForEvent("filechooser");
    await click("Upload receipt");
    await (await chooser).setFiles(file);
  };
  for (const file of [
    { ...image, mimeType: "image/svg+xml" },
    { ...image, buffer: Buffer.from("invalid") },
  ]) {
    await pick(file);
    await page
      .getByRole("alert")
      .filter({ hasText: /Choose a PNG|could not be read/ })
      .waitFor();
    assert.ok(await page.locator("#read-receipt").isDisabled());
    await click("Close inbox");
  }
  await pick(image);
  await click("Enter manually");
  await page.waitForFunction(
    () => document.querySelector("#receipt img")?.naturalWidth > 0,
  );
  await click("Enlarge");
  await fits();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#receipt img"));
  assert.equal(await readSave(), before);
  await pick(image);
  await click("Enter manually");
  await field("label").fill("Bakery");
  await field("amount").fill("12.50");
  assert.equal(await readSave(), before);
  await click("Confirm & post");
  await check("#spent", "$37.50");
  assert.doesNotMatch(
    await readSave(),
    /fictional-example|blob:|data:image|base64|iVBOR/,
  );
  // Simulate an OS share with a synthetic multipart navigation in the controlled scope.
  // The test sender is a browser-only page. The app itself cannot submit forms to a server.
  await page.route(origin + "/test-sender", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<link rel="icon" href="/icon-192.png"><form action="/share" method="post" enctype="multipart/form-data"><input type="file" name="receipt"><button>Send</button></form>',
    }),
  );
  await page.goto(origin + "/test-sender");
  await page.locator("input").setInputFiles(image);
  await click("Send");
  await page.waitForFunction(
    () => document.querySelector("#photo-preview img")?.naturalWidth > 0,
  );
  assert.equal(page.url(), origin + "/");
  assert.ok(await page.locator("#read-receipt").isEnabled());
  await click("Close inbox");
  await check("#spent", "$37.50");
  const urls = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) =>
      n.startsWith("cuadra-shell-"),
    );
    if (names.length !== 1) return [];
    return (await (await caches.open(names[0])).keys())
      .map((r) => r.url)
      .sort();
  });
  assert.deepEqual(
    urls,
    [...allowed]
      .filter((path) => path !== "/sw.js")
      .map((path) => origin + path)
      .sort(),
  );
  await page.close();
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  await context.setOffline(true);
  page = await context.newPage();
  const response = await page.goto(origin);
  assert.ok(response.fromServiceWorker());
  await check("#spent", "$37.50");
  await check("#paid", "$97.50");
  await check(".budget span", "$22.50 left · $60.00 budget");
  await check("#income", "$250.00");
  await transaction("Offline", "1");
  await check("#spent", "$38.50");
  await click("Load example");
  await click("Open example");
  await click("Review (7)");
  await page.locator("summary").click();
  await page
    .locator("section img")
    .evaluateAll((imgs) => Promise.all(imgs.map((i) => i.decode())));
  await page.locator("#ledger").selectOption("0");
  await click("Saved locally");
  await click("Delete saved copy");
  assert.equal(await readSave(), null);
  await page.reload();
  await check("#spent", "$0.00");
  await page.goto(origin + "/#add");
  await page.getByRole("dialog").waitFor();
  await click("Cancel");
  await check("#spent", "$0.00");
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(
    "Personal spending, group handoff, screenshot selection, simulated share, storage and cold offline launch passed.",
  );
} finally {
  await context?.close();
  if (server.listening) server.close();
}
