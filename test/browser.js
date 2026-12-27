import { chromium } from "playwright";
import assert from "node:assert/strict";
import { server } from "../server.js";
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const url = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(url + "/package.json")).status, 404);
  const outgoing = [];
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === url) return route.continue();
    outgoing.push(route.request().url());
    return route.abort();
  });
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const check = async (text) =>
    assert.ok((await page.locator("body").innerText()).includes(text), text);
  const dialog = page.getByRole("dialog");
  const item = (id) =>
    page
      .locator("article")
      .filter({
        has: page.locator("small", { hasText: new RegExp("^" + id + " · ") }),
      });
  const act = (id, name) =>
    item(id).getByRole("button", { name, exact: true }).click();
  const assertDialog = async (expected) =>
    assert.ok((await dialog.innerText()).includes(expected), expected);
  const reset = async () => {
    await click("Load example");
    await click("Replace group");
    await click("Review (7)");
  };
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await click("Review (7)");
  await page.locator("summary").click();
  assert.equal(await page.locator("img").count(), 2);
  await page
    .locator("img")
    .evaluateAll((images) => Promise.all(images.map((i) => i.decode())));
  await fits();
  assert.ok(
    await item("A1")
      .locator("button")
      .evaluateAll((buttons) => {
        const [review, skip] = buttons.map((b) => b.getBoundingClientRect());
        return (
          review.height >= 44 && skip.height >= 44 && skip.left > review.right
        );
      }),
  );
  for (const [id, source] of [
    ["A2", "09:15 · Ref M1"],
    ["B1", "09:15 · Ref M1"],
    ["B2", "16:40 · Ref M2"],
  ]) {
    await act(id, "Skip");
    await assertDialog(id + " · " + source);
    await click("Cancel");
  }
  await act("B1", "Review");
  await assertDialog("Possible duplicate of A2");
  await click("Confirm & post");
  assert.ok(await dialog.isVisible());
  await dialog.getByRole("button", { name: "Skip", exact: true }).click();
  await assertDialog("B1 · 09:15 · Ref M1");
  await click("Cancel");
  await check("Review (7)");
  for (const id of ["A1", "A2", "B1", "B2", "B3", "B4", "B5"]) {
    const skip = id === "B1" || id === "B5";
    await act(id, skip ? "Skip" : "Review");
    await click(skip ? "Confirm skip" : "Confirm & post");
    assert.ok(await page.locator("details").evaluate((d) => d.open));
  }
  await click("Expenses");
  await check("$118.90");
  await check("A2 · 09:15 · Ref M1");
  await check("B2 · 16:40 · Ref M2");
  await act("B2", "Remove");
  await assertDialog("B2 · 16:40 · Ref M2");
  await click("Cancel");
  await click("Settle up");
  for (const net of ["−$18.29", "+$35.72", "+$3.28", "−$20.71"])
    await check(net);
  await reset();
  await act("A1", "Review");
  await page.locator("select[name=payer]").selectOption("1");
  await page.getByRole("checkbox").nth(2).uncheck();
  await page.getByRole("checkbox").nth(3).uncheck();
  await click("Confirm & post");
  await act("B4", "Review");
  assert.equal(await page.locator("select[name=payer]").inputValue(), "1");
  assert.deepEqual(
    await page
      .locator("input[name=person]:checked")
      .evaluateAll((inputs) => inputs.map((i) => i.value)),
    ["0", "1"],
  );
  await click("Confirm & post");
  await click("Expenses");
  assert.ok(
    (await item("B4").innerText()).includes("Person 2 received refund"),
  );
  await reset();
  await act("A1", "Skip");
  await click("Confirm skip");
  await act("B4", "Review");
  await assertDialog("Original purchase A1 is missing");
  await click("Confirm & post");
  assert.ok(await dialog.isVisible());
  await click("Cancel");
  await act("B5", "Review");
  await page.getByLabel(/I checked the warning/).check();
  await click("Confirm & post");
  await check("Review (5)");
  await click("New group");
  await page.getByLabel("Group name").fill("Dinner");
  const people = page.getByLabel("People, separated by commas");
  await people.fill("Team A, Team  A");
  await click("Create group");
  await assertDialog("Check for duplicates");
  await people.fill("A,B,C, ");
  await click("Create group");
  await click("Review (0)");
  await check("Nothing waiting for review");
  assert.equal(await page.locator("img,details").count(), 0);
  await click("Expenses");
  await click("+ Add expense");
  await assertDialog("Enter an amount to see each share.");
  await page.getByLabel("Description").fill("Soup");
  await page.getByLabel("Amount in USD").fill("12.01");
  await page.getByRole("checkbox").first().uncheck();
  await click("Confirm & post");
  await check("B $6.01 · C $6.00");
  await click("Edit");
  await page.getByLabel("Amount in USD").fill("10");
  await click("Confirm edit");
  await click("Shared wallets");
  await page.locator("[name=wallet]").nth(1).fill("Home");
  await page.locator("[name=wallet]").nth(2).fill(" home ");
  await click("Save wallets");
  await check("B (Home) · C (Home)");
  await click("Settle up");
  await check("Wallet · Home → A");
  await check("$10.00");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(outgoing, []);
  assert.deepEqual(errors, []);
  console.log(
    "Browser review, custom group, editing, wallet and settlement passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
