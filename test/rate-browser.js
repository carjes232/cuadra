import assert from "node:assert/strict";
import { chromium } from "playwright";
import { server } from "../server.js";
import { storageKey } from "../web/journal.js";

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const service = "https://api.frankfurter.dev/v2/rate/";
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
    // Never reach the real provider, even if routing fails.
    args: ["--host-resolver-rules=MAP api.frankfurter.dev ~NOTFOUND"],
  });
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
  });
  const errors = [],
    calls = [];
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (e) => errors.push(e.message));
  let delayed,
    wrongDay = false;
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.startsWith(origin + "/") || url.startsWith("blob:"))
      return route.continue();
    calls.push(url);
    if (
      !url.startsWith(service) ||
      req.method() !== "GET" ||
      req.postData() ||
      req.headers().referer ||
      req.headers().cookie ||
      req.headers().authorization
    ) {
      errors.push(url);
      return route.abort();
    }
    const [base, quote] = new URL(url).pathname.split("/").slice(-2);
    const date = new URL(url).searchParams.get("date");
    const body = {
      base,
      quote,
      date: wrongDay ? "2000-01-01" : date,
      rate: base === "COP" ? 0.00025 : date === "2025-03-07" ? 1.135 : 1.2,
    };
    if (delayed) {
      const latch = delayed;
      delayed = null;
      latch.started.resolve();
      await latch.hold.promise;
    }
    await route.fulfill({
      json: body,
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const delay = () => {
    const started = Promise.withResolvers();
    const hold = Promise.withResolvers();
    delayed = { started, hold };
    return {
      hold,
      async wait() {
        const timer = setTimeout(
          () => started.reject(Error("Lookup did not start.")),
          7500,
        );
        try {
          await started.promise;
        } finally {
          clearTimeout(timer);
        }
      },
    };
  };
  const $ = (s) => page.locator(s),
    click = (s) => $(s).click(),
    fill = (s, v) => $(s).fill(v),
    select = (s, v) => $(s).selectOption(v);
  const saved = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  const entries = async () => (await saved()).books[1].entries;
  const rate = "dialog[open] .rate-value",
    toggle = "dialog[open] .auto-rate";
  const status = (part) =>
    $("dialog[open] .rate-status").filter({ hasText: part }).waitFor();
  const fits = async () =>
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll("dialog[open], dialog[open] .rate-box"),
        ].every((e) => e.scrollWidth <= e.clientWidth),
      ),
    );
  const start = async (date = "2025-03-07") => {
    await click("#add");
    await fill("[name=label]", "Tram");
    await fill("[name=amount]", "10");
    await fill("[name=date]", date);
    await select("[name=payer]", "1");
    await select("[name=currency]", "EUR");
  };
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await click("#new");
  await fill("[name=title]", "Weekend");
  await fill("[name=people]", "Me,Guest");
  await click("[name=travel]");
  await click("#confirm");
  await start();
  assert.equal(await $(toggle).isChecked(), false);
  assert.deepEqual(calls, []);
  await click(toggle);
  await status("Daily rate");
  assert.equal(await $(rate).inputValue(), "1.135");
  assert.match(await $("#preview").innerText(), /Settles as \$11.35/);
  assert.deepEqual(calls, [service + "EUR/USD?date=2025-03-07"]);
  assert.equal(await saved(), null);
  await fits();
  await click("#confirm");
  await click("#storage");
  await click("#confirm");
  const [first] = await entries();
  assert.equal(first.rateSource, "frankfurter");
  assert.equal(first.exchange.rate, "1.135");
  assert.match(await $("section").innerText(), /Frankfurter/);
  await start();
  await status("Cached");
  assert.equal(calls.length, 1);

  // Changing the date invalidates a daily quote. A later override wins a race.
  const old = delay();
  await fill("[name=date]", "2025-03-08");
  await old.wait();
  assert.equal(await $(rate).inputValue(), "");
  await fill("[name=date]", "2025-03-07");
  await status("Cached");
  old.hold.resolve();
  assert.equal(await $(rate).inputValue(), "1.135");
  const pending = delay();
  await fill("[name=date]", "2025-03-09");
  await pending.wait();
  await fill(rate, "1.18");
  pending.hold.resolve();
  await fill("[name=date]", "2025-03-10");
  assert.equal(await $(rate).inputValue(), "1.18");
  await click("#confirm");
  const [original, manual] = await entries();
  assert.deepEqual(original, first);
  assert.equal(manual.rateSource, undefined);
  assert.equal(manual.exchange.rate, "1.18");
  assert.equal(calls.length, 3);
  await click("[data-edit='0']");
  assert.equal(await $(rate).inputValue(), "1.135");
  wrongDay = true;
  await click("#fields .get-rate");
  await status("Kept your rate");
  assert.equal(await $(rate).inputValue(), "1.135");
  await fill("[name=date]", "2025-03-11");
  await status("Enter a rate or retry");
  assert.equal(await $(rate).inputValue(), "");
  wrongDay = false;
  await click("#fields .get-rate");
  await status("Daily rate");
  assert.equal(await $(rate).inputValue(), "1.2");
  await click("#cancel");
  assert.deepEqual((await entries())[0], first);

  // Confirmations must not transfer to a quote arriving after review.
  const scan = delay();
  await $("#picker").setInputFiles("examples/recibo-cop.png");
  await $("#manual").waitFor();
  await select("#read-language", "spa");
  await click("#read-receipt");
  await $("#description").waitFor({ timeout: 30000 });
  await scan.wait();
  await select("#payer", "0");
  await click("#checked-photo");
  assert.ok(await $("#post").isDisabled());
  scan.hold.resolve();
  await status("Daily rate");
  assert.ok(!(await $("#checked-photo").isChecked()));
  assert.equal(
    calls.at(-1),
    service + "COP/USD?date=" + (await $("#transaction-date").inputValue()),
  );
  assert.match(await $("#shares").innerText(), /COP 49,900.00 → \$12.48/);
  assert.equal((await entries()).length, 2);
  await fits();
  await click("#checked-photo");
  await click("#post");
  await click("#inbox-close");
  assert.equal((await entries())[2].rateSource, "frankfurter");
  await click("[data-edit='2']");
  await fill(rate, "0.00028");
  await click("#post");
  assert.equal((await entries())[2].rateSource, undefined);
  // Neither the permission nor an in-flight result follows a change of group.
  const late = delay();
  await start("2025-03-12");
  await late.wait();
  await click("#cancel");
  await click("#new");
  await fill("[name=title]", "Other");
  await fill("[name=people]", "Me,Guest");
  await click("[name=travel]");
  await click("#confirm");
  await start();
  late.hold.resolve();
  assert.equal(await $(toggle).isChecked(), false);
  assert.ok(await $("#fields .get-rate").isHidden());
  assert.equal(await $(rate).inputValue(), "");
  await click("#cancel");
  const previous = calls.length;

  // A cold offline open can reuse a saved daily rate with no network consent.
  await context.setOffline(true);
  await page.reload();
  await select("#ledger", "1");
  await start();
  assert.equal(await $(toggle).isChecked(), false);
  assert.equal(await $(rate).inputValue(), "");
  await click("#fields .get-rate");
  await status("Cached");
  assert.equal(await $(rate).inputValue(), "1.135");
  await click(toggle);
  await select("#fields .direction", "USD");
  await status("Offline");
  assert.equal(await $(rate).inputValue(), "");
  await fill(rate, "0.9");
  await click("#cancel");
  await start("9999-12-31");
  await status("past date");
  assert.equal(await $(rate).inputValue(), "");
  await click("#cancel");
  await click("#travel");
  assert.equal(await $("[name=automatic]").isChecked(), true);
  await click("[name=automatic]");
  await click("#confirm");
  await click("#storage");
  await click("#confirm");
  assert.equal(await saved(), null);
  assert.equal(calls.length, previous);
  assert.deepEqual(errors, []);
  console.log(
    "Mocked daily rates, opt-in, delayed replies, overrides, scan confirmation and offline reuse passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
