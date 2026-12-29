import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { hosted } from "../hosted/server.js";

const server = hosted({ file: ":memory:", origin: "http://127.0.0.1" });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const p = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const pass = randomBytes(18).toString("hex"),
    name = "qa_" + randomBytes(6).toString("hex");
  const errors = [],
    writes = [];
  p.on("pageerror", (err) => errors.push(err.name));
  p.on("request", (req) => {
    if (req.url() === origin + "/api/journal" && req.method() === "POST")
      writes.push(req.postData());
  });
  const click = (id) => p.click(id);
  const waitSaved = () =>
    p.waitForFunction(
      () =>
        document.querySelector("#draft-status")?.textContent ===
        "Saved on this device",
    );
  async function login(account, create = true) {
    await p.goto(origin);
    if (create) await click("#switch");
    await p.fill("[name=name]", account);
    await p.fill("[name=password]", pass);
    await click("button[type=submit]");
    await p.waitForSelector("#add");
    await click("#open-inbox");
  }
  const logout = async () => {
    await click("#inbox-close");
    await click("#logout");
    await p.waitForURL(origin + "/");
  };
  await login(name);
  assert.equal(await p.isChecked("#remember"), false);
  await click("#remember");
  await waitSaved();
  await click("#bank-import");
  const data =
    "Date,Description,Amount,Currency,Reference,Status\n2026-02-01,POS Lumen #123,-7,USD,F001,posted\n2026-02-02,Lumen REF 876,-8,USD,F002,posted\n2026-02-03,Lumen,-9,USD,F003,posted\n2026-02-04,<sample>,2,USD,F004,pending";
  await p.setInputFiles("#csv-file", {
    name: "sample.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(data),
  });
  await click("#csv-read");
  await p.waitForSelector("#csv-error:not(:empty)");
  await p.selectOption("#csv-direction", "negative");
  await click("#csv-read");
  await p.waitForSelector("#csv-add");
  assert.match(await p.innerText("#csv-preview"), /<sample>/);
  assert.ok(
    await p.evaluate(
      () =>
        document.querySelector(".inbox-body").scrollWidth <=
        document.querySelector(".inbox-body").clientWidth,
    ),
  );
  await click("#csv-add");
  await waitSaved();
  assert.equal(writes.length, 0);
  await logout();
  await login(name + "b");
  assert.equal(await p.locator(".draft").count(), 0);
  await logout();
  await login(name, false);
  assert.equal(await p.locator(".draft").count(), 4);
  const draft = (ref) => p.locator(".draft").filter({ hasText: ref }).click();
  await draft("F004");
  assert.equal(await p.locator("#post").count(), 0);
  await click("#dismiss");
  await waitSaved();
  for (const ref of ["F001", "F002"]) {
    await draft(ref);
    await p.selectOption("#category", "Home");
    const saved = p.waitForResponse(
      (r) =>
        r.url() === origin + "/api/journal" && r.request().method() === "POST",
    );
    await click("#post");
    assert.equal((await saved).status(), 200);
    await waitSaved();
  }
  await p.reload();
  await click("#open-inbox");
  assert.equal(await p.locator(".draft").count(), 1);
  await draft("F003");
  assert.match(
    await p.innerText(".category-hint"),
    /2 previous purchases.*Home/,
  );
  assert.equal(await p.inputValue("#category"), "Other");
  await p.fill("#description", "Lumen supplies");
  await click("#save-corrections");
  await waitSaved();
  await p.reload();
  await click("#open-inbox");
  await draft("F003");
  assert.equal(await p.inputValue("#description"), "Lumen supplies");
  // Force a reopen before the browser dispatches the previous dialog's close event.
  await p.evaluate(() => {
    const inbox = document.querySelector("#inbox");
    const picker = document.querySelector("#picker");
    window.previousClose = new Promise((resolve) =>
      inbox.addEventListener("close", () => resolve(), { once: true }),
    );
    picker.addEventListener("change", () => inbox.close(), {
      capture: true,
      once: true,
    });
  });
  await p.setInputFiles("#picker", "examples/receipt.png");
  await p.evaluate(() => window.previousClose);
  assert.equal(await p.locator("#read-receipt").count(), 1);
  await click("#read-receipt");
  await p.waitForSelector("#original", { timeout: 40000 });
  await click("#inbox-back");
  await waitSaved();
  await p.reload();
  await click("#open-inbox");
  await draft("F034");
  await p.locator("#original").evaluate((image) => image.decode());
  assert.equal(await p.isChecked("#checked-photo"), false);
  await click("#inbox-back");
  await click("#remember");
  await p.waitForFunction(() =>
    document
      .querySelector("#draft-status")
      ?.textContent.startsWith("Temporary"),
  );
  await p.reload();
  await click("#open-inbox");
  assert.equal(await p.locator(".draft").count(), 0);
  assert.equal(writes.length, 2);
  // A stale tab cannot recreate a removed inbox.
  assert.equal(
    await p.evaluate(async () => {
      const { draftStore } = await import("/drafts.js");
      const first = await draftStore("synthetic-check");
      await first.write({ queue: [], photos: [] });
      const stale = await draftStore("synthetic-check");
      await first.write(null);
      try {
        await stale.write({ queue: [], photos: [] });
        return false;
      } catch {
        return !(await draftStore("synthetic-check")).saved;
      }
    }),
    true,
  );
  assert.doesNotMatch(writes.join(""), /F003|F004|sample\.csv|receipt\.png/);
  assert.deepEqual(errors, []);
  console.log(
    "Bank preview, account separation, saved drafts and photos, category learning and local deletion passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
