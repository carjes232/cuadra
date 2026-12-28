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
  const settle = () => page.getByRole("button", { name: "Settle up" }).click();
  const group = async (people) => {
    await click("#new");
    await fill("[name=title]", "Weekend");
    await fill("[name=people]", people);
    await select("[name=member]", "1");
    await confirm();
  };
  await page.clock.setFixedTime(new Date("2026-10-14T12:00:00"));
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await new Promise((r) => {
    server.close(r);
    server.closeAllConnections();
  });
  await page.context().setOffline(true);
  await page.reload();

  // Create a custom category first, while still in temporary mode.
  const custom = 'Pets & "Vet" <b>';
  await click("#manage-categories");
  await fill("[name=newCategory]", " food ");
  await confirm();
  assert.match(await text("#error"), /already/);
  await fill("[name=newCategory]", custom);
  await confirm();
  assert.equal(await saved(), null);
  await click("#notice button");
  await confirm();
  assert.deepEqual((await saved()).books[0].customCategories, [custom]);
  await click("#budget");
  await fill("[name=limit]", "60");
  await confirm();

  await group("A, B");
  await click("#add");
  await fill("[name=label]", "Supplies");
  await fill("[name=amount]", "20");
  await select("[name=payer]", "0");
  await select("[name=category]", custom);
  await confirm();
  await settle();
  assert.equal(await text(".repay-row strong"), "$10.00");
  const initial = await saved();
  await click("[data-repay]");
  assert.equal(await value("[name=from]"), "1");
  assert.equal(await value("[name=to]"), "0");
  assert.equal(await value("[name=amount]"), "10.00");
  await fill("[name=amount]", "10.01");
  assert.ok(await $("#confirm").isDisabled());
  assert.match(await text("#repayment-preview"), /exceeds/);
  await fill("[name=amount]", "5,00");
  await fill("[name=date]", "2025-03-07");
  assert.match(await text("#repayment-preview"), /\$5.00 left/);
  await fits();
  await click("#cancel");
  assert.deepEqual(await saved(), initial);
  const partial = async () => {
    await click("[data-repay]");
    await fill("[name=amount]", "5,00");
    await fill("[name=date]", "2025-03-07");
  };
  await partial();
  await confirm();
  assert.equal(await text(".repay-row strong"), "$5.00");
  await partial();
  assert.ok(await $("#confirm").isDisabled());
  await click("[name=another]");
  await fill("[name=amount]", "4.99");
  await fill("[name=amount]", "5");
  assert.ok(await $("#confirm").isDisabled());
  await click("[name=another]");
  await confirm();
  assert.equal(await text(".settled"), "All settled.");
  assert.equal(await $(".payment-record").count(), 2);
  await fits();
  await page.reload();
  assert.equal(await text("#spent"), "$10.00");
  assert.equal(await text("#paid"), "$0.00");
  assert.equal(await text(".budget span"), "$50.00 left · $60.00 budget");
  assert.equal(await $(".activity article").count(), 1);
  assert.equal(await text("[data-filter] span"), custom);
  await click("[data-filter]");
  assert.equal(await text(".trend-label b"), custom + " by month");
  assert.equal(await $(".trend-label b b").count(), 0);
  await click("#manage-categories");
  await click("[data-rename]");
  await fill("[name=replacement]", "Pet care");
  await confirm();
  assert.match(await text("#clear-filter"), /Pet care/);
  await click("#clear-filter");
  await select("#ledger", "1");
  await click("#add");
  await fill("[name=label]", "Supplies");
  assert.equal(await text("#fields .category-hint button"), "Use Pet care");
  await click("#cancel");
  await settle();
  const paid = await saved();
  await click("[data-remove-repayment='1']");
  await click("#cancel");
  assert.deepEqual(await saved(), paid);
  await click("[data-remove-repayment='1']");
  await confirm();
  assert.equal(await $(".payment-record").count(), 1);
  assert.equal(await text(".repay-row strong"), "$5.00");
  await page.getByRole("button", { name: "Expenses", exact: true }).click();
  await click("[data-edit]");
  await fill("[name=amount]", "6");
  await confirm();
  await settle();
  assert.equal(await text(".repay-row b"), "A → B");
  assert.equal(await text(".repay-row strong"), "$2.00");

  // The wallet label is not a person. A later wallet change must retain the actual payer.
  await group("A, B, C, D");
  await click("#add");
  await fill("[name=label]", "Cab");
  await fill("[name=amount]", "40");
  await select("[name=payer]", "0");
  await select("[name=category]", "");
  await fill("#fields [name=newCategory]", "Road trip");
  await confirm();
  await click("#members button:first-of-type");
  for (const [i, w] of ["Left", "Left", "Right", "Right"].entries())
    await $("[name=wallet]").nth(i).fill(w);
  await confirm();
  await settle();
  await click("[data-repay]");
  assert.equal(await value("[name=from]"), "");
  assert.equal(await value("[name=to]"), "");
  assert.ok(await $("#confirm").isDisabled());
  await select("[name=from]", "3");
  await select("[name=to]", "1");
  await fill("[name=amount]", "7.50");
  await confirm();
  assert.equal(await text(".repay-row strong"), "$12.50");
  assert.equal(await text(".payment-record b"), "D → B");
  await fits();
  await select("#ledger", "0");

  // A canceled or invalid inline category never changes a saved journal.
  const before = await saved();
  await click("#add");
  await fill("[name=label]", "Supplies");
  await fill("[name=amount]", "6");
  await select("[name=category]", "");
  await fill("#fields [name=newCategory]", " pet  CARE ");
  await confirm();
  assert.match(await text("#error"), /already/);
  await fill("#fields [name=newCategory]", "Discard me");
  await click("#cancel");
  assert.deepEqual(await saved(), before);
  await click("#add");
  await fill("[name=label]", "Supplies");
  await fill("[name=amount]", "6");
  await confirm();
  await click("#review-categories");
  await select("[name=choice0]", "Pet care");
  await confirm();
  const beforeDelete = await saved();
  await click("#manage-categories");
  await click("[data-delete-category='0']");
  assert.match(await text("#fields"), /2 entries/);
  assert.equal(await value("[name=replacement]"), "");
  await confirm();
  assert.deepEqual(await saved(), beforeDelete);
  await select("[name=replacement]", "Road trip");
  await click("#cancel");
  assert.deepEqual(await saved(), beforeDelete);
  await click("#manage-categories");
  await click("[data-delete-category='0']");
  await select("[name=replacement]", "Road trip");
  await confirm();
  const data = await saved();
  assert.equal(data.version, 6);
  assert.deepEqual(data.books[0].customCategories, ["Road trip"]);
  assert.ok(data.books.every((b) => b.entries[0].category === "Road trip"));
  assert.equal(await text("#spent"), "$19.00");
  assert.equal(await text("[data-filter] b"), "$19.00");

  // A real offline scan can create a category without undoing the photo check.
  await $("#picker").setInputFiles("examples/receipt.png");
  await $("#manual").waitFor();
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await click("#checked-photo");
  await select("#category", "");
  assert.ok(await $("#post").isDisabled());
  await fill("#inbox [name=newCategory]", "Road trip");
  assert.ok(await $("#post").isDisabled());
  const long = "A".repeat(32);
  await fill("#inbox [name=newCategory]", long);
  assert.ok(await $("#checked-photo").isChecked());
  assert.ok(await $("#post").isEnabled());
  assert.deepEqual(await saved(), data);
  await fits();
  await click("#post");
  await click("#inbox-close");
  assert.equal(await text("#spent"), "$45.76");
  await click("[data-filter]");
  await fits();
  await page.reload();
  await fill("#month", "2026-08");
  const receipt = $(".activity article").filter({ hasText: "HARBOR TABLE" });
  await receipt.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await value("#category"), long);
  await select("#category", "Road trip");
  await click("#post");
  await $("#inbox").waitFor({ state: "hidden" });
  assert.equal((await saved()).books[0].entries.at(-1).category, "Road trip");
  await page.setViewportSize({ width: 1280, height: 850 });
  await fits();
  assert.deepEqual(errors, []);
  console.log(
    "Offline repayments, wallet members, duplicate review, history, category changes, scanning and reload passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
