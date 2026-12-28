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
  const page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => errors.push(e.message));
  context.on("request", (r) => {
    if (!r.url().startsWith(origin + "/") && !r.url().startsWith("blob:"))
      errors.push(r.url());
  });
  const $ = (s) => page.locator(s),
    click = (s) => $(s).click(),
    select = (s, v) => $(s).selectOption(v),
    fill = (s, v) => $(s).fill(v);
  const value = (s) => $(s).inputValue(),
    check = async (s, v) => assert.equal(await $(s).innerText(), v, s);
  const saved = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  const fits = async () =>
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            "dialog[open],.overview,.trend-plot,.transactions,dialog[open] #fields",
          ),
        ].every((e) => e.scrollWidth <= e.clientWidth),
      ),
    );
  const draft = async (
    label,
    amount,
    date = "2026-09-16",
    currency = "USD",
  ) => {
    await click("#add");
    await fill("[name=label]", label);
    await fill("[name=amount]", amount);
    await fill("[name=date]", date);
    await select("[name=currency]", currency);
  };
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await new Promise((r) => {
    server.close(r);
    server.closeAllConnections();
  });
  await context.setOffline(true);
  await page.reload();
  await fits();
  await draft("Groceries", "20", "2026-08-31");
  await check("#fields .category-hint button", "Use Food");
  assert.equal(await value("[name=category]"), "Other");
  await click("#fields .category-hint button");
  assert.ok(await $("[name=category]").isVisible());
  assert.equal(await value("[name=category]"), "Food");
  assert.equal(await saved(), null);
  await click("#confirm");
  await check("#spent", "$20.00");
  await click("#notice button");
  await click("#confirm");
  await click("#budget");
  await fill("[name=limit]", "80");
  await click("#confirm");
  await draft("Pay", "250");
  await select("[name=sign]", "income");
  assert.ok(await $("[name=category]").isHidden());
  await click("#confirm");
  await click("#budget");
  await click("#copy-budget");
  await click("#confirm");
  await draft("Groceries", "30");
  assert.match(
    await $("#fields .category-hint").innerText(),
    /previous choice/,
  );
  await click("#confirm");
  await check("#net", "$220.00");
  await check(".comparison", "$10.00 more than last month");
  await check(".budget span", "$50.00 left · $80.00 budget");
  const before = await saved();
  await click("#review-categories");
  await click("#fields .suggestion-row button");
  await click("#cancel");
  assert.deepEqual(await saved(), before);
  await click("#review-categories");
  await click("#fields .suggestion-row button");
  await click("#confirm");
  await click("[data-filter=Food]");
  assert.equal(await $(".activity article").count(), 1);
  assert.match(await $(".trend-label").innerText(), /Food by month/);
  await click("#prev-month");
  await check("#spent", "$20.00");
  assert.ok(await $("#clear-filter").isVisible());
  await click("#next-month");
  assert.equal(await $(".activity article").count(), 1);
  await click("#clear-filter");
  assert.equal(await $(".activity article").count(), 2);
  await click("[data-month='2026-08']");
  await check("#spent", "$20.00");
  await click("#next-month");
  await check("#spent", "$30.00");

  await draft("Taxi", "10", "2026-09-16", "EUR");
  await select("[name=category]", "Travel");
  await fill("[name=label]", "Hotel");
  assert.equal(await value("[name=category]"), "Travel");
  await click("#confirm");
  await select("#view-currency", "USD");
  await click("#combine");
  await check("#net", "Incomplete");
  assert.equal(await $(".budget span").count(), 0);
  await click("#fix-rate");
  await fill("#fields .rate-value", "1.20");
  await check("#fields output", "EUR 10.00 → $12.00 for this report");
  await click("#cancel");
  await check("#net", "Incomplete");
  await click("[data-rate]");
  await fill("#fields .rate-value", "1.20");
  await click("#confirm");
  await check("#spent", "$42.00");
  await check("#net", "$208.00");
  await check(".budget span", "$38.00 left · $80.00 budget");
  await fits();
  const journal = await saved();
  assert.equal(journal.books[0].entries[3].amount, 1000);
  assert.equal(journal.books[0].entries[3].currency, "EUR");
  await page.reload();
  await fill("#month", "2026-09");
  await check("#spent", "$42.00");
  await select("#view-currency", "EUR");
  await check("#spent", "EUR 35.00");
  await select("#view-currency", "USD");
  await click("[data-rate]");
  await click("#skip");
  await check("#net", "Incomplete");
  await click("#combine");

  // A Spanish receipt suggests Food. Its personal share uses the group rate
  // and is counted once. A category alone preserves the photo check.
  await click("#new");
  await fill("[name=title]", "Trip");
  await fill("[name=people]", "Me,Guest");
  await select("[name=member]", "0");
  await click("[name=travel]");
  await click("#confirm");
  await $("#picker").setInputFiles("examples/recibo-cop.png");
  await $("#manual").waitFor();
  await select("#read-language", "spa");
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await select("#payer", "0");
  await select("#inbox .direction", "USD");
  await fill("#inbox .rate-value", "4000");
  await click("#checked-photo");
  await check("#inbox .category-hint button", "Use Food");
  await click("#inbox .category-hint button");
  assert.equal(await value("#category"), "Food");
  assert.ok(await $("#post").isEnabled());
  assert.ok(await $("#checked-photo").isChecked());
  await click("#post");
  await click("#inbox-close");
  await select("#ledger", "0");
  assert.equal(await value("#view-currency"), "USD");
  await check("#spent", "$30.00");
  await click("#combine");
  await check("#spent", "$36.24");
  await check("#paid", "$42.48");
  await check("#net", "Incomplete");
  await click("[data-filter=Food]");
  assert.equal(await $(".activity article").count(), 2);
  await fits();
  await page.setViewportSize({ width: 1280, height: 900 });
  await fits();
  const monthField = await $("#month").elementHandle();
  await monthField.focus();
  await page.keyboard.type("10");
  assert.equal(await value("#month"), "2026-10");
  assert.ok(await monthField.evaluate((field) => field.isConnected));
  await click("#clear-filter");
  await draft("Farmacias del barrio", "40000", "2026-09-17", "COP");
  await check("#fields .category-hint button", "Use Health");
  await click("#confirm");
  await click("#fix-rate");
  await check("#confirm", "Save & next rate");
  await select("#fields .direction", "USD");
  await fill("#fields .rate-value", "4000");
  await click("#confirm");
  await page.getByRole("button", { name: "Save rate", exact: true }).waitFor();
  assert.equal(await value("#fields .rate-value"), "");
  assert.ok(!(await $("#fields .auto-rate").isChecked()));
  await fill("#fields .rate-value", "1.20");
  await click("#confirm");
  await check("#spent", "$58.24");
  await check("#net", "$191.76");
  await click("#combine");
  await page.reload();
  await fill("#month", "2026-09");
  await check("#spent", "$30.00");
  await check("#combine", "All in USD");
  assert.deepEqual(errors, []);
  console.log(
    "Offline dashboard, category consent, monthly history, budgets, report rates and Spanish travel shares passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
