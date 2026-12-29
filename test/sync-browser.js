import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { hosted } from "../hosted/server.js";

const server = hosted({ file: ":memory:", origin: "http://127.0.0.1" });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = "http://127.0.0.1:" + server.address().port;
const name = "test_" + randomBytes(6).toString("hex"),
  pass = randomBytes(20).toString("hex");
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const errors = [],
    payloads = [];
  async function device(create) {
    const p = await browser.newPage({ viewport: { width: 390, height: 760 } });
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => errors.push(e.name));
    p.on("request", (req) => {
      if (req.url() === origin + "/api/journal" && req.method() === "POST")
        payloads.push(req.postData());
    });
    await p.goto(origin);
    if (create) await p.click("#switch");
    await p.fill("[name=name]", name);
    await p.fill("[name=password]", pass);
    await p.click("button[type=submit]");
    await p.click("#open-inbox");
    return p;
  }
  const save = async (p, id, expected = 200) => {
    const response = p.waitForResponse(
      (r) =>
        r.url() === origin + "/api/journal" && r.request().method() === "POST",
    );
    await p.click(id);
    assert.equal((await response).status(), expected);
    if (expected === 200)
      await p.waitForFunction(
        () =>
          document.querySelector("#sync").textContent === "Saved to account",
      );
  };
  const a = await device(true);
  assert.equal(await a.isChecked("#cloud"), false);
  const b = await device(false);
  await b.click("#remember");
  await b.waitForSelector("#draft-status:has-text('Saved on this device')");
  a.once("dialog", (d) => d.accept());
  await save(a, "#cloud");
  await a.click("#inbox-close");
  await a.setInputFiles("#picker", "examples/receipt.png");
  await a.waitForSelector("#manual");
  await a.click("#read-receipt");
  await a.waitForSelector("#description", { timeout: 45000 });
  await a.waitForFunction(
    () => document.querySelector("#sync").textContent === "Saved to account",
  );
  const price = a.locator(".line-amount").first();
  const original = await price.inputValue();
  await price.fill("1".repeat(49));
  await a.click("#save-corrections");
  await a.waitForSelector("#shares:has-text('Corrections not saved')");
  await price.fill(original);
  await a.fill("#description", "Synthetic team meal");
  await save(a, "#save-corrections");
  await b.reload();
  await b.click("#open-inbox");
  assert.ok(await b.isChecked("#cloud"));
  await b.click(".draft");
  assert.equal(await b.inputValue("#description"), "Synthetic team meal");
  assert.equal(await b.locator("#original").count(), 0);
  assert.ok(await b.isDisabled("#post"));
  await a.click(".draft");
  await b.click("#checked-photo");
  await save(b, "#post");
  await a.click("#checked-photo");
  await save(a, "#post", 409);
  await a.waitForSelector("#cloud-status:has-text('not saved')");
  await b.reload();
  await b.fill("#month", "2026-08");
  await b.click("#open-inbox");
  assert.equal(await b.locator(".draft").count(), 0);
  assert.equal(await b.innerText("#spent"), "$45.76");
  b.once("dialog", (d) => d.accept());
  await save(b, "#cloud");
  assert.ok(await b.isChecked("#remember"));
  assert.ok(await b.isEnabled("#remember"));
  await a.reload();
  await a.click("#open-inbox");
  assert.equal(await a.isChecked("#cloud"), false);
  await b.waitForSelector("#draft-status:has-text('Saved on this device')");
  assert.doesNotMatch(
    payloads.join(""),
    /receipt\.png|blob:|image\/png|base64|"file":/,
  );
  assert.deepEqual(errors, []);
  await b.click("#inbox-close");
  await b.click("#storage");
  await b.click("#delete-settings summary");
  await b.fill("#delete-pass", pass);
  b.once("dialog", (d) => d.accept());
  await b.click("#erase");
  await b.waitForURL(origin + "/");
  console.log(
    "Two isolated browsers synchronized a corrected receipt, blocked a stale post, disabled sync and deleted the account.",
  );
} finally {
  await browser?.close();
  server.close();
}
