import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright";
import { server } from "../server.js";
import { storageKey } from "../web/journal.js";

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width: 320, height: 568 },
  });
  const errors = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (
      request.method() !== "GET" ||
      (url.protocol !== "blob:" && url.origin !== origin) ||
      url.search ||
      url.pathname.includes("receipt.png")
    )
      errors.push(request.method() + " " + url.origin);
  });
  context.on("page", (page) =>
    page.on("pageerror", (e) => errors.push(e.message)),
  );
  await context.addInitScript(() =>
    Object.defineProperty(globalThis, "LanguageModel", { value: undefined }),
  );
  const warm = await context.newPage();
  await warm.goto(origin);
  await warm.evaluate(() => navigator.serviceWorker.ready);
  await warm.close();
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  await context.setOffline(true);
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  let workers = 0;
  page.on("worker", () => workers++);
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click();
  const saved = () =>
    page.evaluate((key) => localStorage.getItem(key), storageKey);
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          [...document.querySelectorAll("dialog[open],.inbox-body")].every(
            (el) => el.scrollWidth <= el.clientWidth,
          ) && document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  const loadPhoto = async () => {
    const chooser = page.waitForEvent("filechooser");
    await click("#photo");
    await (await chooser).setFiles("examples/receipt.png");
    await $("#manual").waitFor();
  };
  const read = async () => {
    await click("#read-receipt");
    await $("#description").waitFor({ timeout: 30000 });
  };
  // Simulate clipboard and drop events with actual image bytes.
  const transfer = async (event, files) => {
    const input = await page.evaluateHandle(() => {
      const f = document.createElement("input");
      f.type = "file";
      f.multiple = true;
      return f;
    });
    await input.asElement().setInputFiles(files);
    await page.evaluate(
      ([event, input]) => {
        const data = new DataTransfer();
        for (const f of input.files) data.items.add(f);
        const drop = document.querySelector("#drop-zone");
        drop.dispatchEvent(
          event === "paste"
            ? new ClipboardEvent(event, {
                bubbles: true,
                cancelable: true,
                clipboardData: data,
              })
            : new DragEvent(event, {
                bubbles: true,
                cancelable: true,
                dataTransfer: data,
              }),
        );
      },
      [event, input],
    );
    await input.dispose();
  };
  const response = await page.goto(origin);
  assert.ok(response.fromServiceWorker());
  await click("#storage");
  await click("#confirm");
  const empty = await saved();
  await loadPhoto();
  assert.equal(workers, 0);
  assert.equal(await $("#scan").isVisible(), false);
  const preview = await $("#photo-preview img").getAttribute("src");
  assert.match(preview, /^blob:/);
  await fits();
  await read();
  assert.ok(workers > 0);
  assert.equal(await saved(), empty);
  assert.equal(await $("#description").inputValue(), "HARBOR TABLE");
  assert.equal(await $("#total").inputValue(), "45.76");
  assert.equal(await $("#transaction-date").inputValue(), "2026-08-23");
  assert.equal(await $("#currency").inputValue(), "USD");
  assert.equal(await $("#source-ref").inputValue(), "F034");
  assert.deepEqual(
    await $(".line-amount").evaluateAll((nodes) => nodes.map((i) => i.value)),
    ["31.20", "8.95", "-2.50", "3.11", "5.00"],
  );
  assert.match(await $("#item-balance").innerText(), /Matches total/);
  await $("#total").fill("46.76");
  assert.match(await $("#item-balance").innerText(), /1.00 below/);
  await $("#total").fill("44.76");
  assert.match(await $("#item-balance").innerText(), /1.00 above/);
  await $("#total").fill("45.76");
  assert.ok(await $("#post").isDisabled());
  await click("#zoom-doc");
  await fits();
  await click("#checked-photo");
  assert.ok(await $("#post").isEnabled());
  await $("#category").selectOption("Food");
  assert.ok(await $("#post").isEnabled());
  assert.ok(await $("#checked-photo").isChecked());
  assert.equal(await saved(), empty);
  await click("#post");
  await click("#view-journal");
  assert.equal(await $("#spent").innerText(), "$45.76");
  const posted = await saved();
  assert.doesNotMatch(
    posted,
    /SYNTHETIC|receipt\.png|image\/png|blob:|base64|amountText|Payment approved/,
  );
  assert.equal(JSON.parse(posted).books[0].entries.length, 1);
  await page.reload();
  await click("#open-inbox");
  await click("#start-import");
  await transfer("drop", ["examples/receipt.png", "web/icon-192.png"]);
  assert.equal(await $("#batch-files li").count(), 2);
  assert.ok(await $("#read-currency").isHidden());
  assert.equal(await $("#read-receipt").innerText(), "Read 2 receipts");
  await fits();
  await transfer("paste", Array(11).fill("web/icon-192.png"));
  assert.match(await $("#import-error").innerText(), /up to 10/);
  assert.ok(await $("#read-receipt").isDisabled());
  await transfer("paste", ["examples/receipt.png", "examples/receipt.png"]);
  await click("#read-receipt");
  await click("#stop-batch");
  assert.ok((await $(".photo-job").count()) >= 1);
  await click("#empty-inbox");
  await click("#clear-all");
  await click("#start-import");
  await transfer("paste", "examples/receipt.png");
  await $("#manual").waitFor();
  const began = page.waitForEvent("worker");
  await click("#read-receipt");
  const worker = await began;
  const closed = once(worker, "close", { signal: AbortSignal.timeout(6000) });
  assert.ok(await $("#scope").isDisabled());
  await click("#inbox-back");
  await closed;
  assert.match(await $("#reading").innerText(), /stopped/);
  assert.ok(await $("#scope").isEnabled());
  await transfer("drop", "examples/receipt.png");
  await click("#read-receipt");
  await page.getByText(/already in My spending/).waitFor({ timeout: 30000 });
  assert.match(await $("#inbox").innerText(), /already in My spending/);
  assert.equal(await $("#post").count(), 0);
  await click("#inbox-close");
  await loadPhoto();
  await $("#scan-file").setInputFiles("web/icon-192.png");
  await click("#read-receipt");
  await page.waitForFunction(
    () => document.querySelector("#import-error")?.textContent.length > 0,
    null,
    { timeout: 30000 },
  );
  await click("#manual");
  await $("#receipt img").waitFor();
  await click("#cancel");
  assert.equal(await saved(), posted);
  // A misread total is repairable without submitting the photo or rerunning OCR.
  await click("#open-inbox");
  await click("#start-import");
  const damaged = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 900, 480);
    ctx.fillStyle = "black";
    ctx.font = "40px monospace";
    ["TEST CAFE", "USD", "2026-05-18", "Tea 3.00", "TOTAL ???"].forEach(
      (line, i) => ctx.fillText(line, 60, 75 + i * 72),
    );
    return canvas.toDataURL().split(",")[1];
  });
  await $("#scan-file").setInputFiles({
    name: "blur.png",
    mimeType: "image/png",
    buffer: Buffer.from(damaged, "base64"),
  });
  await click("#read-receipt");
  await $("#transcript").waitFor({ timeout: 30000 });
  await fits();
  assert.match(await $("#transcript").inputValue(), /Tea/i);
  await $("#transcript").fill("TEST CAFE\nEUR\nTea 3.00\nTOTAL 3.00");
  await click("#retry-text");
  assert.match(await $("#import-error").innerText(), /currency/);
  await $("#transcript").fill("TEST CAFE\n2026-05-18\nTea 3.00\nTOTAL 3.00");
  await click("#retry-text");
  assert.equal(await $("#currency").inputValue(), "USD");
  assert.equal(await $("#total").inputValue(), "3.00");
  await $("#transaction-date").fill("");
  await click("#post-help button");
  assert.ok(
    await $("#transaction-date").evaluate(
      (el) => el === document.activeElement,
    ),
  );
  await $("#transaction-date").fill("2026-05-18");
  assert.ok(await $("#post").isDisabled());
  await click("#checked-photo");
  assert.ok(await $("#post").isEnabled());
  await click("#inbox-close");
  assert.equal(await saved(), posted);
  // Exercise a batch in a fresh journal while offline. A broken file in
  // the middle must not hide either receipt or bypass duplicate checks.
  await page.evaluate((key) => localStorage.removeItem(key), storageKey);
  await page.reload();
  await click("#storage");
  await click("#confirm");
  const beforeBatch = await saved();
  const chosen = [
    "examples/receipt.png",
    "web/icon-192.png",
    "web/icon-192.png",
    "examples/receipt.png",
  ];
  await $("#picker").setInputFiles(chosen);
  await $("#batch-title").waitFor();
  const workerCount = workers;
  assert.equal(await $("#batch-files li").count(), 4);
  await click("#account-options summary");
  await $("#scope").fill("Shared");
  assert.equal(workers, workerCount);
  await click("#read-receipt");
  await $(".photo-job").first().waitFor({ timeout: 60000 });
  assert.equal(await $(".draft").count(), 2);
  assert.match(await $("#inbox").innerText(), /2 of 4 photos read/);
  assert.match(await $("#inbox").innerText(), /Possible overlap/);
  assert.equal(await saved(), beforeBatch);
  await fits();
  await $("[data-retry-photo]").first().click();
  await click("#manual");
  await click("#cancel");
  await click("#open-inbox");
  assert.equal(await $(".photo-job").count(), 2);
  await $("[data-retry-photo]").first().click();
  await click("#manual");
  await $("[name=label]").fill("Manual purchase");
  await $("[name=amount]").fill("7.99");
  await click("#confirm");
  await click("#open-inbox");
  assert.equal(await $(".photo-job").count(), 1);
  await click("[data-retry-photo]");
  await $("#manual").waitFor();
  assert.equal(await $("#scope").inputValue(), "Shared");
  await $("#scan-file").setInputFiles("examples/receipt.png");
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await click("#inbox-back");
  assert.equal(await $(".photo-job").count(), 0);
  assert.equal(await $(".draft").count(), 3);
  await $(".draft").first().click();
  await click("#checked-photo");
  assert.ok(await $("#post").isDisabled());
  await $("#choice").selectOption("separate");
  await click("#post");
  assert.match(await $("#inbox").innerText(), /Already recorded · 2/);
  assert.equal(await $("#open-inbox").textContent(), "AI inbox");
  assert.equal(JSON.parse(await saved()).books[0].entries.length, 2);
  assert.doesNotMatch(await saved(), /receipt\.png|icon-192|blob:|image\/png/);
  await click("#inbox-close");
  // A new journal can assign the same sample photo item by item in a group.
  await page.evaluate((key) => localStorage.removeItem(key), storageKey);
  await page.reload();
  await click("#new");
  await $("[name=title]").fill("Table");
  await $("[name=people]").fill("Me,Guest");
  await click("#confirm");
  await click("#link");
  await $("[name=me]").selectOption("0");
  await click("#confirm");
  await loadPhoto();
  await read();
  assert.equal(await $("#target").inputValue(), "1");
  await $("#payer").selectOption("0");
  await click("#checked-photo");
  await $(".line").nth(1).locator("input[type=checkbox]").nth(1).uncheck();
  assert.ok(await $("#post").isDisabled());
  await click("#checked-photo");
  const share = await $("#shares").innerText();
  assert.match(share, /I paid \$45\.76/);
  await click("#post");
  await click("#inbox-close");
  await $("#ledger").selectOption("0");
  assert.ok(share.includes("My share " + (await $("#spent").innerText())));
  assert.equal(await $("#spent").innerText(), "$27.36");
  assert.deepEqual(errors, []);
  console.log(
    "Offline photo recognition, explicit review, cancellation, duplicate and manual fallback passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
