import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { hosted } from "../hosted/server.js";
const server = hosted({ file: ":memory:", origin: "http://127.0.0.1" });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = "http://127.0.0.1:" + server.address().port;
const password = randomBytes(18).toString("hex");
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const errors = [];
  async function signup(url) {
    const p = await browser.newPage({ viewport: { width: 360, height: 760 } });
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.name));
    await p.goto(url);
    if (url !== origin) await p.waitForSelector("#invite-note");
    await p.click("#switch");
    await p.fill("[name=name]", "demo_" + randomBytes(6).toString("hex"));
    await p.fill("[name=password]", password);
    await p.click("button[type=submit]");
    await p.waitForSelector("#shared");
    return p;
  }
  const submit = (p) => p.click("#groups-panel form .primary");
  const alias = (p, name) => p.fill("#groups-panel [name=alias]", name);
  const a = await signup(origin);
  await a.click("#shared");
  await a.click("#group-create");
  await a.fill("#groups-panel [name=title]", "Island weekend");
  await alias(a, "Host");
  await a.selectOption("#groups-panel [name=currency]", "EUR");
  await submit(a);
  await a.click("#group-invite");
  const url = await a.inputValue("#group-url");
  assert.ok(url.startsWith(origin + "/join#"));
  const refreshed = a.waitForResponse(
    (r) =>
      r.url().endsWith("/api/groups") &&
      r.request().postDataJSON().action === "view",
  );
  await a.click("#group-refresh");
  await refreshed;
  assert.equal(await a.inputValue("#group-url"), url);
  const b = await signup(url);
  await alias(b, "Guest");
  await submit(b);
  await b.waitForSelector("[data-withdraw]");
  assert.doesNotMatch(await b.innerText("#groups-panel"), /Island weekend/);
  a.once("dialog", (d) => d.accept());
  await a.click("[data-approve]");
  await a.waitForSelector("[data-remove]", { state: "attached" });
  await b.click("[data-space]");
  async function add(p, title, amount) {
    await p.click("#group-add");
    await p.fill("#groups-panel [name=label]", title);
    await p.fill("#groups-panel [name=amount]", amount);
    await submit(p);
    await p.waitForSelector("#group-add");
    assert.ok((await p.innerText("#groups-panel")).includes(title));
  }
  await a.click("#group-budget");
  await a.fill("#groups-panel [name=amount]", "60");
  await submit(a);
  await b.getByText(/EUR 60.00 left/).waitFor();
  assert.equal(await b.locator("#group-budget").count(), 0);
  await add(a, "Dinner", "50");
  await add(b, "Taxi", "20");
  await a.getByText(/Guest → Host · EUR 15.00/).waitFor();
  for (const p of [a, b]) {
    assert.match(await p.innerText("#groups-panel"), /EUR 70.00/);
    assert.match(await p.innerText("#groups-panel"), /EUR 10.00 over budget/);
    assert.ok(
      await p.evaluate(
        () =>
          document.querySelector("#groups-panel").scrollWidth <=
          document.querySelector("#groups-panel").clientWidth,
      ),
    );
  }
  const writes = [];
  b.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/groups"))
      writes.push(r.postDataJSON());
  });
  await b.click("#group-scan");
  await b.setInputFiles(
    "#groups-panel [name=photo]",
    "examples/recibo-cop.png",
  );
  await b.selectOption("#groups-panel [name=language]", "spa");
  await submit(b);
  await b
    .locator("#group-error")
    .filter({ hasText: /COP/ })
    .waitFor({ timeout: 40000 });
  await b.setInputFiles(
    "#groups-panel [name=photo]",
    "examples/recibo-eur.png",
  );
  await b.selectOption("#groups-panel [name=language]", "spa");
  await submit(b);
  await b.waitForSelector("#group-photo", { timeout: 40000 });
  assert.equal(await b.inputValue("#groups-panel [name=amount]"), "23.54");
  await submit(b);
  assert.equal(writes.filter((w) => w.action === "add").length, 0);
  await b.check("#group-checked");
  await b.fill("#groups-panel [name=label]", "Cafe");
  assert.equal(await b.isChecked("#group-checked"), false);
  await a.click("#group-budget");
  await a.click("#group-clear");
  await a.waitForSelector("#group-budget");
  await a.waitForResponse(
    (r) => r.url().endsWith("/api/groups") && r.request().postDataJSON().known,
  );
  assert.equal(await b.inputValue("#groups-panel [name=label]"), "Cafe");
  await b.check("#by-item");
  await b.check("#allow-claims");
  const rows = b.locator("#lines fieldset");
  assert.ok((await rows.count()) >= 2);
  for (const row of await rows.all())
    await row.locator("[name=part]").first().uncheck();
  assert.match(await b.innerText("#line-total"), /Guest · EUR 23.54/);
  await b.check("#group-checked");
  await submit(b);
  await a.getByText(/EUR 93.54/).waitFor();
  await b.getByText(/EUR 93.54/).waitFor();
  assert.doesNotMatch(await b.innerText("#groups-panel"), /over budget/);
  const added = writes.filter((w) => w.action === "add");
  assert.equal(added.length, 1);
  assert.deepEqual(Object.keys(added[0]).sort(), [
    "action",
    "allowClaims",
    "amount",
    "date",
    "id",
    "items",
    "label",
    "participants",
    "payer",
    "space",
  ]);
  assert.ok(added[0].items.every((i) => i.participants.length === 1));
  const act = async (p, sel) => {
    p.once("dialog", (d) => d.accept());
    await p.locator(sel).first().click();
  };
  await act(a, '[data-action="claim"]');
  await act(a, '[data-action="release"]');
  await a.waitForSelector('[data-action="claim"]');
  await b.click("#group-refresh");
  await b.waitForResponse(
    (r) => r.url().endsWith("/api/groups") && r.request().postDataJSON().known,
  );
  await act(b, '[data-action="closeClaims"]');
  await a.waitForSelector('[data-action="claim"]', { state: "detached" });
  await b.click("[data-pay]");
  assert.equal(await b.inputValue("#groups-panel [name=amount]"), "15.00");
  await b.fill("#groups-panel [name=amount]", "5");
  await submit(b);
  await a.getByText(/Guest → Host · EUR 10.00/).waitFor();
  assert.match(await a.innerText(".payment"), /EUR 5.00/);
  assert.equal(await a.locator("[data-reverse]").count(), 0);
  await a.click("#activity summary");
  assert.match(
    await a.innerText("#activity"),
    /Guest recorded a repayment to Host/,
  );
  b.once("dialog", (d) => d.accept());
  await b.click("[data-reverse]");
  await a.getByText(/Guest removed a repayment to Host/).waitFor();
  await b.click("[data-pay]");
  await submit(b);
  await a.getByText(/Host .you. · settled/).waitFor();
  await act(a, "[data-reject]");
  await b.click("[data-pay]");
  assert.equal(await b.inputValue("#groups-panel [name=amount]"), "15.00");
  await submit(b);
  await a.getByText(/Host .you. · settled/).waitFor();
  assert.match(await a.innerText("#groups-panel"), /EUR 93.54/);
  await act(a, "[data-confirm]");
  await b.getByText(/Confirmed by recipient/).waitFor();
  assert.equal(await b.locator("[data-reverse]").count(), 0);
  await a.click("#activity summary");
  assert.match(await a.innerText("#activity summary"), /unread/);
  await a.click("#mark-read");
  await a.waitForSelector("#mark-read", { state: "detached" });
  await a.click("#groups-back");
  await a.waitForSelector("[data-space]");
  assert.doesNotMatch(await a.innerText("[data-space]"), /unread/);
  await a.click("[data-space]");
  await a.click("#membership summary");
  a.once("dialog", (d) => d.accept());
  await a.click("[data-remove]");
  await a.getByText(/Guest .left./).waitFor();
  await b.waitForSelector("#group-error:not(:empty)");
  await a.click("#membership summary");
  a.once("dialog", (d) => d.accept());
  await a.click("#group-exit");
  await a.waitForSelector("#group-create");
  for (const p of [a, b]) {
    await p.click("#group-close");
    assert.equal(await p.innerText("#spent"), "$0.00");
    await p.click("#storage");
    await p.click("#delete-settings summary");
    await p.fill("#delete-pass", password);
    p.once("dialog", (d) => d.accept());
    await p.click("#erase");
    await p.waitForURL(origin + "/");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Two accounts, invitation signup, approval, live updates, group budget, local Spanish receipt review, item claims, repayment confirmation, unread notifications, history, settlement, removal and cleanup passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
