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
  await page.clock.setFixedTime(new Date("2026-02-08T12:00:00"));
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await new Promise((r) => {
    server.close(r);
    server.closeAllConnections();
  });
  await page.context().setOffline(true);
  await page.reload();

  const add = async (label, date, amount) => {
    await click("#add");
    await fill(field("label"), label);
    await fill(field("date"), date);
    await fill(field("amount"), amount);
    await confirm();
    await $("#fields").waitFor({ state: "hidden" });
  };
  await view(1);
  await click("#pattern-demo summary");
  await $("#pattern-demo .pattern-evidence").waitFor();
  assert.match(await text("#pattern-demo"), /2026-04-30/);
  assert.equal(await saved(), null);
  await fits();
  await view(0);
  await click("#storage");
  await confirm();
  assert.deepEqual((await me()).entries, []);

  const name = 'Movie club <b> "Test"';
  await add(name, "2025-11-30", "9.99");
  await add(name, "2025-12-31", "9.99");
  assert.equal(await $("#detection-notice").count(), 0);
  await add(name, "2026-01-31", "11.99");
  const before = await saved();
  assert.deepEqual(before.books[0].schedules, []);
  assert.equal(before.books[0].entries.length, 3);
  assert.equal(await text("#spent"), "$11.99");
  await click("#detection-notice");
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "suggestions",
  );
  assert.match(await text(".suggestions"), /Possible subscription/);
  assert.match(await text(".suggestions"), /\+\$2.00 since last time/);
  assert.ok((await text(".suggestions")).includes(name));
  assert.equal(await $(".suggestions b b").count(), 0);
  await fits();
  await click("[data-hint]");
  assert.equal(await value(field("start")), "2026-02-28");
  assert.match(await text("#schedule-preview"), /2026-03-31/);
  assert.match(await text(".pattern-evidence"), /2025-11-30/);
  assert.equal(await value(field("amount")), "11.99");
  assert.equal(await value(field("kind")), "subscription");
  await $(field("amount")).press("Enter");
  assert.ok(await $("#confirm").isVisible());
  await fits();
  await click("#cancel");
  assert.deepEqual(await saved(), before);

  await click("[data-hide-hint]");
  assert.equal(await $("[data-hint]").count(), 0);
  await page.reload();
  assert.equal(await $("#detection-notice").count(), 0);
  await view(1);
  await click("#restore-hints");
  assert.deepEqual(await saved(), before);
  await click("[data-hint]");
  await fill(field("label"), "Film plan");
  await select(field("category"), "Leisure");
  await confirm();
  assert.equal((await me()).schedules.length, 1);
  assert.deepEqual((await me()).entries, before.books[0].entries);
  assert.equal(await $("[data-hint]").count(), 0);
  assert.equal(await value("#month"), "2026-02");
  await page.reload();
  await view(1);
  await click("#next-month");
  assert.ok(await $('[data-due="1-2026-03-31"]').isVisible());
  await click("#prev-month");

  // A higher linked payment is evidence, never permission to change a price.
  await click("[data-charge]");
  await fill(field("amount"), "14.00");
  await fill(field("date"), "2026-02-08");
  await confirm();
  const posted = await saved();
  assert.equal(posted.books[0].schedules[0].amount, 1199);
  assert.match(await text(".suggestions"), /\+\$2.01 above estimate/);
  await click("[data-hint]");
  assert.equal(await text("#confirm"), "Update estimate");
  await click("#cancel");
  assert.deepEqual(await saved(), posted);
  await click("[data-hint]");
  await confirm();
  assert.equal((await me()).schedules[0].amount, 1400);
  assert.deepEqual((await me()).entries, posted.books[0].entries);
  assert.equal(await $("[data-hint]").count(), 0);

  // The user already posted a purchase by hand. Confirm the match once.
  await click("#add-bill");
  await fill(field("label"), "Internet");
  await fill(field("amount"), "20.00");
  await fill(field("start"), "2026-01-04");
  await confirm();
  await add("Internet", "2025-11-04", "20");
  await add("Internet", "2025-12-04", "20");
  await add("Internet", "2026-01-05", "22");
  const manual = await saved();
  const spent = await text("#spent");
  await click("#detection-notice");
  await click("[data-hint]");
  assert.equal(await text("#confirm"), "Link & update");
  assert.match(await text("#fields"), /2026-01-04/);
  await fits();
  await click("#cancel");
  assert.deepEqual(await saved(), manual);
  await click("[data-hint]");
  await confirm();
  assert.deepEqual((await me()).entries.at(-1).occurrence, {
    id: 2,
    due: "2026-01-04",
  });
  assert.equal((await me()).entries.length, manual.books[0].entries.length);
  assert.equal((await me()).schedules[1].amount, 2200);
  assert.equal(await $("[data-hint]").count(), 0);
  await page.reload();
  await fill("#month", "2026-01");
  assert.equal(await text("#spent"), spent);
  await view(1);
  assert.equal(await text('[data-due="2-2026-01-04"]'), "Unlink");
  await page.setViewportSize({ width: 1280, height: 850 });
  await fits();
  assert.deepEqual(errors, []);
  console.log(
    "Offline recurring suggestions, evidence, hide and restore, month-end renewals and price reviews passed.",
  );
} finally {
  await browser?.close();
  if (server.listening) server.close();
}
