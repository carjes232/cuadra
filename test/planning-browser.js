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
  const page = await browser.newPage({ viewport: { width: 320, height: 690 } });
  const errors = [];
  page.setDefaultTimeout(7000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.context().on("request", (r) => {
    if (!r.url().startsWith(origin + "/") && !r.url().startsWith("blob:"))
      errors.push(r.url());
  });
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click(),
    select = (s, v) => $(s).selectOption(v),
    fill = (s, v) => $(s).fill(v);
  const value = (s) => $(s).inputValue(),
    text = (s) => $(s).innerText();
  const saved = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k)), storageKey);
  const fits = async () =>
    assert.deepEqual(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            "dialog[open],dialog[open] #fields,.inbox-body,.transactions,.settlement",
          ),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth)
          .map((el) => el.id || el.tagName),
      ),
      [],
    );
  const confirm = () => click("#confirm");
  const view = (i) => click(`[data-page="${i}"]`);
  const me = async () => (await saved()).books[0];
  const field = (name) => `#fields [name="${name}"]`;
  const limit = (name) => $("#fields").getByLabel(name, { exact: true });
  await page.clock.setFixedTime(new Date("2026-10-14T12:00:00"));
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await new Promise((r) => {
    server.close(r);
    server.closeAllConnections();
  });
  await page.context().setOffline(true);
  await page.reload();

  // Start on a long month. A schedule alone must never post a purchase.
  await view(1);
  await click("#add-subscription");
  await fill(field("label"), "Movie night");
  await fill(field("amount"), "12.50");
  await fill(field("start"), "2026-08-31");
  await select(field("category"), "Leisure");
  assert.match(
    await text("#schedule-preview"),
    /08-31 · 2026-09-30 · 2026-10-31/,
  );
  await fits();
  await confirm();
  assert.equal(await saved(), null);
  await click("#notice button");
  await confirm();
  assert.equal((await me()).entries.length, 0);
  assert.equal(await value("#month"), "2026-08");
  assert.match(await text(".plan-summary"), /\$12.50 \/ month/);
  assert.match(await text(".plan-summary"), /\$150.00 \/ year/);
  await fits();
  const initial = await saved();
  const first = '[data-charge="0"]';
  await click(first);
  await click("#cancel");
  assert.deepEqual(await saved(), initial);
  await click('[data-skip-charge="0"]');
  await confirm();
  assert.equal(await text(first), "Undo skip");
  await click(first);
  await confirm();
  assert.deepEqual(await saved(), initial);
  await click(first);
  await fill(field("amount"), "13");
  await confirm();
  assert.equal((await me()).entries[0].amount, 1300);
  assert.equal(await text(first), "Unlink");
  await click('[data-plan-edit="1"]');
  assert.ok(await $(field("start")).isDisabled());
  assert.ok(await $(field("frequency")).isDisabled());
  await fill(field("amount"), "14");
  await confirm();
  assert.equal((await me()).entries[0].amount, 1300);
  await view(0);
  assert.match(await text("#plan-notice"), /1 due for review/);
  await click("#plan-notice");
  assert.equal(await value("#month"), "2026-09");
  await click(first);
  assert.equal(await value(field("date")), "2026-09-30");
  await confirm();
  await view(0);
  assert.match(await text("#plan-notice"), /Coming up/);
  await click("#plan-notice");
  assert.equal(await value("#month"), "2026-10");
  await click(first);
  assert.ok(await $("#confirm").isDisabled());
  await fill(field("date"), "2026-10-14");
  assert.ok(await $("#confirm").isEnabled());
  await click("#cancel");
  await click('[data-pause="1"]');
  await confirm();
  assert.match(await text(".plan-summary"), /No active subscriptions/);
  assert.equal(await $(first).count(), 0);
  await click('[data-pause="1"]');
  await confirm();
  await click("#prev-month");

  // Compare posted spending, keep invalid edits atomic and only copy blanks.
  await view(2);
  await click("#budget");
  await fill(field("limit"), "80");
  await confirm();
  await click("#category-budgets");
  await limit("Food").fill("30");
  await limit("Leisure").fill("-10");
  await confirm();
  assert.match(await text("#error"), /positive limit for Leisure/);
  assert.deepEqual((await me()).categoryBudgets, []);
  await limit("Leisure").fill("10");
  await fits();
  await confirm();
  const leisure = "[data-budget-filter=Leisure]";
  assert.match(await text(leisure), /\$4.00 over/);
  assert.match(await text("[data-budget-filter=Food]"), /\$30.00 left/);
  await fits();
  await click("#next-month");
  await click("#category-budgets");
  await limit("Food").fill("31");
  await click("#copy-limits");
  assert.equal(await limit("Food").inputValue(), "31");
  assert.equal(await limit("Leisure").inputValue(), "10.00");
  await confirm();
  assert.match(await text(leisure), /\$10.00 left/);
  await click("#prev-month");
  await click(leisure);
  assert.equal(await text("#spent"), "$14.00");
  assert.equal(
    await $("[data-filter=Leisure]").getAttribute("aria-pressed"),
    "true",
  );
  await click("#clear-filter");

  // Repeat an existing personal expense. Link the first date, keeping one row.
  await click("#add");
  await fill(field("label"), "Utilities");
  await fill(field("amount"), "29");
  await fill(field("date"), "2026-09-01");
  await confirm();
  await click("[data-repeat-entry]");
  assert.ok(await $(field("start")).isDisabled());
  await confirm();
  assert.equal((await me()).entries.length, 3);
  assert.deepEqual((await me()).entries[2].occurrence, {
    id: 2,
    due: "2026-09-01",
  });

  // Recognize a real synthetic image offline, then link it without reposting.
  await view(0);
  await $("#picker").setInputFiles("examples/receipt.png");
  await $("#manual").waitFor();
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await click("#checked-photo");
  await click("#post");
  await click("#inbox-close");
  assert.equal(await text("#spent"), "$58.76");
  await view(1);
  await click("#add-bill");
  await fill(field("label"), "Dining");
  await fill(field("amount"), "45.76");
  await fill(field("start"), "2026-08-24");
  await confirm();
  const receiptCharge = '[data-due="3-2026-08-24"]';
  await click(receiptCharge);
  assert.ok(await $("#confirm").isDisabled());
  await select(field("match"), "link-0");
  assert.equal(await text("#confirm"), "Confirm link");
  await fits();
  await confirm();
  assert.equal((await me()).entries.length, 4);
  assert.equal(await text(receiptCharge), "Unlink");
  await click(receiptCharge);
  await confirm();
  assert.equal((await me()).entries.length, 4);
  await click(receiptCharge);
  await select(field("match"), "link-0");
  await confirm();
  await view(0);
  const receipt = $(".activity article").filter({ hasText: "HARBOR TABLE" });
  await receipt.getByRole("button", { name: "Edit", exact: true }).click();
  await select("#category", "Food");
  await click("#post");
  await $("#inbox").waitFor({ state: "hidden" });
  const beforeReload = await saved();
  await page.reload();
  await fill("#month", "2026-08");
  await view(1);
  assert.equal(await text(receiptCharge), "Unlink");
  assert.deepEqual(await saved(), beforeReload);
  await click('[data-stop="1"]');
  await confirm();
  assert.equal((await me()).schedules.length, 2);
  assert.equal((await me()).entries.length, 4);
  await view(0);
  assert.equal(await text("#spent"), "$58.76");
  await fits();
  await page.setViewportSize({ width: 1280, height: 850 });
  await view(2);
  await fits();
  await view(1);
  await fits();
  assert.deepEqual(errors, []);
  console.log(
    "Offline schedules, month ends, renewal costs, budgets, receipt linking, edits and reload passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
