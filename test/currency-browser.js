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
    locale: "es-CO",
    viewport: { width: 320, height: 620 },
  });
  const errors = [];
  context.on("request", (req) => {
    const url = new URL(req.url());
    if (
      req.method() !== "GET" ||
      url.search ||
      (url.protocol !== "blob:" && url.origin !== origin)
    )
      errors.push(req.method() + " " + url.origin);
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click();
  const fill = (s, v) => $(s).fill(v);
  const select = (s, v) => $(s).selectOption(v);
  const saved = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("dialog[open],.inbox-body")].every(
            (el) => el.scrollWidth <= el.clientWidth,
          ),
      ),
    );
  const read = async (code) => {
    await $("#picker").setInputFiles(
      "examples/recibo-" + code.toLowerCase() + ".png",
    );
    await $("#manual").waitFor();
    assert.equal(await $("#read-language").inputValue(), "spa");
    await fits();
    await click("#read-receipt");
    await $("#description").waitFor({ timeout: 30000 });
    assert.equal(await $("#currency").inputValue(), code);
    assert.ok(await $("#currency").isDisabled());
    assert.ok(await $("#post").isDisabled());
    await fits();
  };
  const budget = async (amount) => {
    await click("#budget");
    await fill("[name=limit]", amount);
    await click("#confirm");
  };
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
  await fill("[name=title]", "Mercado");
  await fill("[name=people]", "Me,Guest");
  await select("[name=currency]", "COP");
  await click("#confirm");
  await click("#link");
  await select("[name=me]", "0");
  await click("#confirm");
  await read("EUR");
  assert.equal(await $("#description").inputValue(), "CAFÉ DEL BOCETO");
  assert.equal(await $("#total").inputValue(), "23.54");
  assert.equal(await $("#transaction-date").inputValue(), "2026-05-24");
  await select("#payer", "0");
  await click("#checked-photo");
  assert.ok(await $("#post").isDisabled());
  assert.match(await $("#shares").innerText(), /group uses COP/);
  await select("#target", "0");
  assert.ok(await $("#post").isDisabled());
  await click("#checked-photo");
  await click("#post");
  await click("#inbox-close");
  assert.equal(await $("#spent").innerText(), "EUR 23.54");
  await budget("50,00");
  assert.match(await $(".budget span").innerText(), /EUR 26.46 left/);
  await click("#add");
  await select("[name=currency]", "USD");
  await fill("[name=label]", "Lunch");
  await fill("[name=amount]", "23.54");
  await fill("[name=date]", "2026-05-24");
  await click("#confirm");
  assert.equal(await $("#spent").innerText(), "$23.54");
  await budget("100");
  assert.match(await $(".budget span").innerText(), /\$76.46 left/);
  const before = await saved();
  await click("[data-edit]");
  await select("[name=destination]", "1");
  await click("#confirm");
  assert.match(await $("#error").innerText(), /group uses COP/);
  assert.deepEqual(await saved(), before);
  await click("#cancel");
  await click("[data-currency=EUR]");
  await click("section [data-edit]");
  assert.equal(await $("#currency").inputValue(), "EUR");
  await fill("#description", "Café");
  await click("#post");
  await $("#inbox").waitFor({ state: "hidden" });
  await page.reload();
  await fill("#month", "2026-05");
  assert.equal(await $("#view-currency").inputValue(), "EUR");
  assert.match(await $(".budget span").innerText(), /EUR 26.46 left/);
  await select("#ledger", "1");
  await read("COP");
  assert.equal(await $("#total").inputValue(), "49900.00");
  await select("#payer", "0");
  await click("#checked-photo");
  assert.match(await $("#shares").innerText(), /My share COP 24,950.00/);
  await click("#post");
  await click("#inbox-close");
  await page.getByRole("button", { name: "Settle up" }).click();
  assert.match(await $("section").innerText(), /COP 24,950.00/);
  await select("#ledger", "0");
  assert.equal(await $("#spent").innerText(), "COP 24,950.00");
  assert.equal(await $("#paid").innerText(), "COP 49,900.00");
  await fits();
  const journal = await saved();
  assert.deepEqual(
    journal.books[0].entries.map((e) => [e.label, e.currency]),
    [
      ["Café", "EUR"],
      ["Lunch", "USD"],
    ],
  );
  assert.equal(journal.books[1].entries[0].currency, "COP");
  assert.doesNotMatch(
    JSON.stringify(journal),
    /image\/png|\.png|blob:|amountText/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Offline Spanish OCR, group currency checks, separate budgets, linked shares and reload passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
