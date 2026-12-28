import assert from "node:assert/strict";
import { chromium } from "playwright";
import { server } from "../server.js";
import { storageKey } from "../web/journal.js";

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
  });
  const errors = [];
  context.on("request", (r) => {
    const url = new URL(r.url());
    if (
      r.method() !== "GET" ||
      url.search ||
      (url.protocol !== "blob:" && url.origin !== origin)
    )
      errors.push(r.method() + " " + url.origin);
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click();
  const select = (s, v) => $(s).selectOption(v);
  const fill = (s, v) => $(s).fill(v);
  const value = (s) => $(s).inputValue();
  const saved = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll("dialog[open],.inbox-body,.rate-box"),
          ].every((el) => el.scrollWidth <= el.clientWidth),
      ),
    );
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  await context.setOffline(true);
  await page.reload();
  await click("#storage");
  await click("#confirm");
  await click("#new");
  await fill("[name=title]", "Weekend");
  await fill("[name=people]", "Me,Guest");
  await click("[name=travel]");
  await click("#confirm");
  await click("#link");
  await select("[name=me]", "0");
  await click("#confirm");

  // Scan an actual Spanish receipt. Even a valid quote must be confirmed.
  await $("#picker").setInputFiles("examples/recibo-cop.png");
  await $("#manual").waitFor();
  await select("#read-language", "spa");
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await select("#payer", "0");
  await click("#checked-photo");
  assert.ok(await $("#post").isDisabled());
  await fill("#inbox .rate-value", "0.00025");
  assert.match(await $("#shares").innerText(), /COP 49,900.00 → \$12.48/);
  assert.ok(!(await $("#checked-photo").isChecked()));
  await select("#target", "0");
  assert.ok(await $("#inbox .rate-box").isHidden());
  await select("#target", "1");
  assert.equal(await value("#inbox .rate-value"), "");
  await select("#payer", "0");
  await fill("#inbox .rate-value", "4000");
  assert.ok(await $("#post").isDisabled());
  assert.match(await $("#inbox output").innerText(), /direction/);
  await select("#inbox .direction", "USD");
  assert.equal(await value("#inbox .rate-value"), "");
  await fill("#inbox .rate-value", "4.000");
  assert.equal(await $("#inbox .decimal-rate").innerText(), "Use 4 COP");
  assert.ok(await $("#post").isDisabled());
  await click("#inbox .whole-rate");
  assert.equal(await value("#inbox .rate-value"), "4000");
  await fits();
  assert.match(await $("#shares").innerText(), /My share \$6.24/);
  assert.equal((await saved()).books[1].entries.length, 0);
  await click("#checked-photo");
  await click("#post");
  await click("#inbox-close");
  assert.match(await $("section").innerText(), /COP 49,900.00/);
  assert.match(await $("section").innerText(), /1 USD = 4000 COP/);

  // Reuse a previous quote explicitly. A later edit only affects this row.
  const start = async (label, amount, code, payer) => {
    await click("#add");
    await fill("[name=label]", label);
    await select("[name=currency]", code);
    await fill("[name=amount]", amount);
    await fill("[name=date]", "2026-09-16");
    await select("[name=payer]", payer);
  };
  await start("Ride", "10.000", "COP", "1");
  assert.equal(await value("#fields .rate-value"), "");
  await click("#fields .reuse-rate");
  assert.equal(await value("#fields .direction"), "USD");
  assert.equal(await value("#fields .rate-value"), "4000");
  assert.match(await $("#preview").innerText(), /Settles as \$2.50/);
  await select("[name=currency]", "EUR");
  assert.equal(await value("#fields .rate-value"), "");
  await select("[name=currency]", "COP");
  await click("#fields .reuse-rate");
  await fits();
  await click("#confirm");
  await click("[data-edit='1']");
  await fill("#fields .rate-value", "5000");
  await click("#confirm");
  await start("Dinner", "10,00", "EUR", "1");
  await fill("#fields .rate-value", "1,200");
  await click("#fields .decimal-rate");
  assert.equal(await value("#fields .rate-value"), "1.2");
  await click("#confirm");
  await start("Refund", "2.00", "EUR", "1");
  await select("[name=sign]", "-1");
  await click("#fields .reuse-rate");
  await click("#confirm");
  await start("Tea", "3.00", "USD", "0");
  assert.ok(await $("#fields .rate-box").isHidden());
  await click("#confirm");
  const trip = (await saved()).books[1];
  assert.deepEqual(
    trip.entries.map((e) => e.exchange?.rate),
    ["4000", "5000", "1.2", "1.2", undefined],
  );
  assert.match(await $("section h2").innerText(), /\$27.08/);
  await click("#travel");
  assert.ok(await $("[name=travel]").isDisabled());
  await click("#confirm");
  await click("[data-edit='0']");
  assert.equal(await value("#inbox .rate-value"), "4000");
  await fill("#inbox .rate-value", "4500");
  await click("#inbox-back");
  assert.deepEqual((await saved()).books[1], trip);
  await page.reload();
  await select("#ledger", "1");
  await page.getByRole("button", { name: "Settle up" }).click();
  assert.match(await $("section").innerText(), /Guest → Me\s+\$1.94/);
  await fits();
  await select("#ledger", "0");
  await fill("#month", "2026-09");
  assert.equal(await value("#view-currency"), "USD");
  assert.equal(await $("#spent").innerText(), "$13.54");
  assert.equal(await $("#combine").innerText(), "Show USD only");
  await click("#combine");
  assert.equal(await $("#spent").innerText(), "$1.50");
  await click("[data-currency=COP]");
  assert.equal(await $("#spent").innerText(), "COP 29,950.00");
  assert.match(
    await $("section").innerText(),
    /My share for settlement \$6.24/,
  );
  await click("[data-currency=EUR]");
  assert.equal(await $("#spent").innerText(), "EUR 4.00");

  // Moving a personal row must be atomic, including an invalid first attempt.
  await click("#add");
  await fill("[name=label]", "Snack");
  await fill("[name=amount]", "5");
  await fill("[name=date]", "2026-09-16");
  await click("#confirm");
  const before = await saved();
  await click("[data-edit]");
  await select("[name=destination]", "1");
  await fill("#fields .rate-value", "0");
  await click("#confirm");
  assert.deepEqual(await saved(), before);
  await click("#fields .reuse-rate");
  await click("#confirm");
  assert.equal((await saved()).books[0].entries.length, 0);
  assert.equal((await saved()).books[1].entries.length, 6);
  await select("#ledger", "1");
  await click("[data-edit='0']");
  await fill("#inbox .rate-value", "4500");
  await click("#post");
  await $("#inbox").waitFor({ state: "hidden" });
  const updated = (await saved()).books[1].entries;
  assert.equal(updated[0].exchange.rate, "4500");
  assert.equal(updated[1].exchange.rate, "5000");
  assert.deepEqual(updated[0].items, trip.entries[0].items);
  assert.deepEqual(updated[0].origins, trip.entries[0].origins);
  await click("#new");
  await fill("[name=title]", "Another trip");
  await fill("[name=people]", "Me,Guest");
  await click("#confirm");
  await click("#travel");
  await click("[name=travel]");
  await click("#confirm");
  assert.equal((await saved()).books[2].travel, true);
  assert.deepEqual(errors, []);
  console.log(
    "Offline travel group, OCR, inverse rates, edits, refunds, transfers, reload and personal handoff passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
