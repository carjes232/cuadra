import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { server } from "../server.js";
import { example } from "../web/inbox-example.js";
import { storageKey } from "../web/journal.js";

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      r.method() !== "GET" ||
      (url.protocol !== "blob:" && (url.origin !== origin || url.search))
    )
      errors.push(r.url());
  });
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click();
  const select = (s, v) => $(s).selectOption(v);
  const fill = (s, v) => $(s).fill(v);
  const content = (s) => $(s).innerText();
  const draft = (ref) => $(".draft").filter({ hasText: ref }).click();
  const saved = () => page.evaluate((k) => localStorage.getItem(k), storageKey);
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          [...document.querySelectorAll("dialog[open],.inbox-body")].every(
            (el) => el.scrollWidth <= el.clientWidth,
          ) && document.documentElement.scrollWidth <= innerWidth,
      ),
      "Fits mobile width",
    );
  async function split() {
    assert.ok(await $("#post").isDisabled());
    await select("#payer", "0");
    assert.match(await content("#shares"), /My share \$18\.00/);
    const lunch = $(".line").nth(1);
    await lunch.locator("input[type=checkbox]").nth(1).uncheck();
    await lunch.locator("input[type=checkbox]").nth(2).uncheck();
    assert.match(
      await content("#shares"),
      /My share \$26\.00 · I paid \$54\.00/,
    );
    assert.match(await content("#shares"), /Owed to me \$28\.00/);
    assert.ok(await $("#post").isDisabled());
    await select("#choice", "link-0");
    await select("#category", "Food");
    assert.equal(await $("#choice").inputValue(), "link-0");
    assert.ok(await $("#post").isEnabled());
    await fits();
    await click("#post");
    assert.match(await content("#inbox"), /Linked and recorded once/);
    assert.equal(await $(".draft").count(), 3);
  }
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await click("#open-inbox");
  await click("#start-import");
  await page.waitForFunction(
    () =>
      !document.querySelector("#availability").textContent.includes("Checking"),
  );
  console.log("Browser image model ready:", await $("#scan").isVisible());
  await fits();
  await click("#assistant-import > summary");
  await fill("#response", "{}");
  await click("#import");
  assert.match(await content("#import-error"), /missing fields/);
  await click("#inbox-back");
  await page.context().setOffline(true);
  await click("#practice");
  await fits();
  await draft("C41");
  assert.ok(await $("#post").isDisabled());
  await click("[data-switch]");
  await $("#original").evaluate((img) => img.decode());
  assert.ok(await $("#original").evaluate((img) => img.naturalWidth > 0));
  await split();
  await draft("H23");
  assert.equal(await $("#post").count(), 0);
  await click("#dismiss");
  await click("#restore-drafts");
  await draft("P09");
  assert.ok(await $("#post").isDisabled());
  await click("#inbox-back");
  await draft("KIOSK");
  assert.equal(await $("#transaction-date").inputValue(), "");
  await fill("#transaction-date", "2026-06-07");
  await select("#currency", "USD");
  assert.match(await content("#item-balance"), /1\.00/);
  assert.equal(await content("#review-currency"), "USD");
  assert.doesNotMatch(
    await content("#review-flags"),
    /Check date|Check currency/,
  );
  assert.ok(await $("#post").isDisabled());
  await click("#inbox-close");
  assert.equal(await saved(), null);
  assert.equal(await content("#spent"), "$0.00");
  await click("#storage");
  await click("#confirm");
  await click("#new");
  await fill("[name=title]", "Dinner");
  await fill("[name=people]", "Me,Guest 1,Guest 2");
  await click("#confirm");
  await click("#link");
  await select("[name=me]", "0");
  await click("#confirm");
  const before = await saved();
  await click("#open-inbox");
  await click("#start-import");
  await click("#assistant-import > summary");
  await fill("#response", JSON.stringify(example));
  await click("#import");
  assert.equal(await saved(), before);
  await draft("T07");
  await split();
  await click("#inbox-close");
  const after = await saved();
  assert.doesNotMatch(
    after,
    /amountText|dateText|P09|Incoming transfer|KIOSK|file|blob:/,
  );
  const journal = JSON.parse(after);
  assert.equal(journal.version, 7);
  assert.equal(journal.books[1].entries.length, 1);
  assert.equal(journal.books[1].entries[0].origins.length, 2);
  await click("[data-edit]");
  await $(".line-amount").first().fill("35.00");
  assert.ok(await $("#post").isDisabled());
  await $(".line-amount").first().fill("36.00");
  await fill("#description", "Meal");
  await click("#post");
  await select("#ledger", "0");
  assert.equal(await content("#spent"), "$26.00");
  assert.equal(await content("#paid"), "$54.00");
  await page.reload();
  await fill("#month", "2026-06");
  assert.equal(await content("#spent"), "$26.00");
  assert.match(await content("section"), /Meal/);
  await click("#open-inbox");
  assert.equal(await $(".draft").count(), 0);
  await click("#start-import");
  await click("#assistant-import > summary");
  await $("#response-file").setInputFiles({
    name: "receipt.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(example)),
  });
  await click("#import");
  await $(".draft").first().waitFor();
  assert.match(await content("#inbox"), /Already recorded · 2/);
  assert.equal(await content("#open-inbox"), "AI inbox (3)");
  await draft("C41");
  assert.match(await content("#inbox"), /already in Dinner/);
  assert.equal(await $("#post").count(), 0);
  await click("#inbox-back");
  await draft("T07");
  assert.equal(await $("#post").count(), 0);
  await click("#inbox-back");
  await draft("P09");
  await select("#credit-type", "refund");
  assert.ok(await $("#post").isEnabled());
  await click("#inbox-back");
  await click("#empty-inbox");
  await click("#clear-all");
  await page.setViewportSize({ width: 1100, height: 780 });
  // Stand-in only. Exercise the browser API contract without downloading a model.
  const response = structuredClone(example);
  response.documents = response.documents.slice(2);
  response.documents[0].merchant = '<img src=x onerror="bad()">';
  response.documents[0].rows.unshift({
    ...response.documents[0].rows[0],
    label: "Included tax",
    amountText: "0,00",
    cents: 0,
  });
  await page.evaluate((payload) => {
    globalThis.sessions = [];
    Object.defineProperty(globalThis, "LanguageModel", {
      configurable: true,
      value: {
        availability: async () => "available",
        create: async () => ({
          async prompt(messages) {
            const [prompt, image] = messages[0].content;
            sessions.push([prompt.type, image.type, image.value.type]);
            return JSON.stringify(payload);
          },
          destroy() {
            sessions.push("closed");
          },
        }),
      },
    });
  }, response);
  await click("#start-import");
  const file = {
    name: "test.png",
    mimeType: "image/png",
    buffer: readFileSync("web/icon-192.png"),
  };
  await $("#scan-file").setInputFiles({
    ...file,
    buffer: Buffer.from("invalid"),
  });
  await page.waitForFunction(() =>
    document
      .querySelector("#import-error")
      ?.textContent.includes("could not be read"),
  );
  assert.ok(await $("#scan").isDisabled());
  await $("#scan-file").setInputFiles(file);
  assert.deepEqual(await page.evaluate(() => sessions), []);
  await click("#scan");
  await draft("<img");
  assert.deepEqual(await page.evaluate(() => sessions), [
    ["text", "image", "image/png"],
    "closed",
  ]);
  assert.equal(await $("#inbox img").count(), 1);
  assert.ok((await $("#original").getAttribute("src")).startsWith("blob:"));
  assert.match(await content(".evidence"), /On-device reading/);
  assert.match(await content(".evidence"), /Included tax · 0,00/);
  assert.match(await content(".evidence"), /No reference/);
  assert.equal(await $(".line").count(), 3);
  // Test data with a corrected reference and an ambiguous source date.
  await fill("#source-ref", "QO81");
  await fill("#description", "Travel snack");
  await fill("#transaction-date", "2026-06-07");
  await select("#currency", "USD");
  await fill("#total", "9.50");
  assert.ok(await $("#post").isDisabled());
  await click("#checked-photo");
  await click("#post");
  await click("#inbox-close");
  assert.equal(await content("#spent"), "$35.50");
  assert.doesNotMatch(
    await saved(),
    /amountText|dateText|blob:|test\.png|onerror/,
  );
  const confirmed = await saved();
  assert.doesNotMatch(confirmed, /Included tax/);
  assert.equal(
    JSON.parse(confirmed).books[0].entries.at(-1).origins[0].ref,
    "QO81",
  );
  await page.evaluate(() => {
    LanguageModel.create = async () => ({
      prompt(messages, { signal }) {
        sessions.push("reading");
        return new Promise((resolve, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          }),
        );
      },
      destroy() {
        sessions.push("cancelled");
      },
    });
  });
  await click("#open-inbox");
  await click("#start-import");
  await $("#scan-file").setInputFiles(file);
  await click("#scan");
  await page.waitForFunction(() => sessions.at(-1) === "reading");
  await click("#inbox-close");
  await page.waitForFunction(() => sessions.at(-1) === "cancelled");
  await click("#open-inbox");
  assert.equal(await $(".draft").count(), 0);
  assert.equal(await saved(), confirmed);
  assert.deepEqual(errors, []);
  console.log(
    "Offline replay, import, split, edit, reload, duplicate blocking and simulated image API passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
