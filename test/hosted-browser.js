import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { hosted } from "../hosted/server.js";

const server = hosted({ file: ":memory:", origin: "http://127.0.0.1" });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const user = "sample_" + randomBytes(6).toString("hex"),
  pass = randomBytes(20).toString("hex");
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const errors = [];
  const create = async () => {
    const context = await browser.newContext({
      viewport: { width: 350, height: 700 },
      locale: "en-US",
    });
    context.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
    context.on("request", (req) => {
      if (new URL(req.url()).hostname === "accounts.google.com")
        errors.push("Unexpected Google request");
    });
    context.setDefaultTimeout(9500);
    const p = await context.newPage();
    await p.goto(origin);
    return p;
  };
  const login = async (page, signup) => {
    if (signup) await page.click("#switch");
    await page.fill("[name=name]", user);
    await page.fill("[name=password]", pass);
    await page.click("button[type=submit]");
    await page.waitForURL(origin + "/app");
    await page.waitForSelector("#add");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  };
  const one = await create();
  await login(one, true);
  await one.click("#add");
  await one.fill("[name=label]", "Dinner");
  await one.fill("[name=amount]", "45");
  await one.selectOption("[name=category]", "Food");
  const saved = one.waitForResponse(
    (r) =>
      r.url() === origin + "/api/journal" && r.request().method() === "POST",
  );
  await one.click("#confirm");
  assert.equal((await saved).status(), 200);
  assert.equal(await one.evaluate(() => localStorage.length), 0);
  await one.click("#storage");
  const download = one.waitForEvent("download");
  await one.click("#download");
  const path = await (await download).path();
  await one.click("#recovery-settings summary");
  await one.fill("#recovery-pass", pass);
  await one.click("#generate");
  await one.waitForSelector("#recovery-value");
  const code = await one.inputValue("#recovery-value");
  assert.equal(code.length, 64);
  await one.click("#dismiss");
  await one.click("#storage");
  assert.equal(await one.inputValue("#recovery-value"), "");
  await one.click("#import-settings summary");
  await one.setInputFiles("#import-file", {
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await one.waitForSelector("#preview-import:has-text('valid Cuadra')");
  assert.ok(await one.isDisabled("#replace-journal"));
  await one.setInputFiles("#import-file", path);
  await one.waitForSelector("#preview-import:has-text('Entries · 1')");
  one.once("dialog", (d) => d.dismiss());
  await one.click("#replace-journal");
  assert.ok(await one.isVisible("#replace-journal"));
  one.once("dialog", (d) => d.accept());
  await Promise.all([one.waitForEvent("load"), one.click("#replace-journal")]);
  await one.waitForSelector("#add");
  assert.equal(await one.innerText("#spent"), "$45.00");
  const two = await create();
  await login(two, false);
  assert.equal(await two.innerText("#spent"), "$45.00");
  await two.click("#logout");
  await two.waitForURL(origin + "/");
  await two.click('a[href="/recover"]');
  await two.fill("[name=name]", user);
  await two.fill("[name=code]", code);
  await two.fill("[name=next]", pass);
  await two.click("form button");
  await two.waitForSelector("[role=alert]:has-text('Password reset')");
  await one.reload();
  await one.waitForURL(origin + "/");
  await login(one, false);
  await two.goto(origin + "/app");
  assert.equal(two.url(), origin + "/");
  await one.click("#storage");
  await one.click("summary:has-text('Delete account')");
  await one.fill("#delete-pass", pass);
  one.once("dialog", (d) => d.accept());
  await one.click("#erase");
  await one.waitForURL(origin + "/");
  await one.click("header a");
  await one.waitForURL(origin + "/demo/");
  await one.waitForFunction(
    () => document.querySelector("#offline")?.textContent === "Ready offline",
    null,
    { timeout: 30000 },
  );
  assert.equal(await one.innerText("#spent"), "$0.00");
  await one.context().setOffline(true);
  await one.reload();
  await one.waitForSelector("#add");
  assert.ok(
    await one.evaluate(async () =>
      (await caches.keys()).every((k) => k.startsWith("cuadra-demo-")),
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Registration, save, separate-device sign-in, sign-out, deletion and isolated offline demo passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
