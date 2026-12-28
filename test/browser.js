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
  const dialog = page.locator("dialog[open]").last();
  const payer = page.locator("select[name=payer]");
  const amount = page.getByLabel("Amount in USD");
  const description = page.getByLabel("Description", { exact: true });
  const item = (id) =>
    page.locator("article").filter({
      has: page.locator("small", { hasText: new RegExp("^" + id + " · ") }),
    });
  const act = (id, name) =>
    item(id).getByRole("button", { name, exact: true }).click();
  const assertDialog = async (expected) =>
    assert.ok((await dialog.innerText()).includes(expected), expected);
  const reset = async () => {
    await click("Load example");
    await click("Open example");
    await click("Review (7)");
  };
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  const visibleActions = async () => {
    await fits();
    assert.ok(
      await dialog.evaluate(async (el) => {
        // The opening transform can put a 44px button on fractional pixels.
        await Promise.all(
          el.getAnimations().map((animation) => animation.finished),
        );
        const box = el.getBoundingClientRect();
        const buttons = [...el.querySelectorAll("button")].filter(
          (button) => !button.closest("[hidden]"),
        );
        return (
          el.scrollWidth <= el.clientWidth &&
          buttons.filter((button) => button.closest(".actions")).length >= 2 &&
          buttons.every((button) => {
            const rect = button.getBoundingClientRect();
            if (rect.height < 44 || rect.width < 44) return false;
            // In-field actions scroll vertically with the rest of the form.
            if (button.closest("#fields"))
              return rect.left >= box.left && rect.right <= box.right;
            return (
              rect.top >= Math.max(0, box.top) &&
              rect.bottom <= Math.min(innerHeight, box.bottom)
            );
          })
        );
      }),
      "Dialog actions should be fully visible",
    );
  };
  const focusedRow = async (text) => {
    assert.ok(
      await page.evaluate((expected) => {
        const button = document.activeElement;
        const rect = button.getBoundingClientRect();
        return (
          button.closest("article")?.innerText.includes(expected) &&
          rect.top >= 0 &&
          rect.bottom <= innerHeight
        );
      }, text),
      "Visible keyboard focus on " + text,
    );
  };
  await reset();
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
  await description.fill("Morning ride");
  await dialog.getByRole("button", { name: "Skip", exact: true }).click();
  await assertDialog("B1 · 09:15 · Ref M1");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await assertDialog("Review B1");
  assert.equal(await description.inputValue(), "Morning ride");
  await click("Cancel");
  await check("Review (7)");
  for (const id of ["A1", "A2", "B1", "B2", "B3", "B4", "B5"]) {
    const skip = id === "B1" || id === "B5";
    await act(id, skip ? "Skip" : "Review");
    if (id === "B1")
      await assertDialog("Possible duplicate of A2 · already posted");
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
  for (const action of ["Edit", "Remove"]) {
    await act("A1", action);
    await assertDialog("Refund B4 will stay unchanged");
    await click("Cancel");
  }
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
  await page.getByLabel("Description", { exact: true }).fill("Soup");
  await page.getByLabel("Amount in USD").fill("12.01");
  await payer.selectOption("0");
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

  // Check the reverse order and the same-price ride with a different reference.
  await page.setViewportSize({ width: 360, height: 640 });
  await reset();
  await act("B1", "Review");
  await visibleActions();
  await page.getByLabel(/I checked the warning/).check();
  await click("Confirm & post");
  await focusedRow("B2 ·");
  assert.match(
    await item("A2").innerText(),
    /duplicate of B1 · already posted/,
  );
  await act("A2", "Review");
  await assertDialog("Possible duplicate of B1 · already posted");
  assert.equal(await page.locator("#fields").evaluate((el) => el.scrollTop), 0);
  await click("Confirm & post");
  assert.ok(await dialog.isVisible());
  await dialog.getByRole("button", { name: "Skip", exact: true }).click();
  await click("Confirm skip");
  await click("Expenses");
  await check("Net total");
  await check("$107.25");
  await click("Review (5)");
  await act("B2", "Review");
  await assertDialog("Likely second ride");
  await click("Confirm & post");
  await click("Expenses");
  await check("$110.05");
  assert.equal(await item("A2").count(), 0);
  await check("B1 · 09:15 · Ref M1");
  await check("B2 · 16:40 · Ref M2");

  await reset();
  await act("A2", "Skip");
  await click("Confirm skip");
  await act("B1", "Review");
  await assertDialog("New purchase");
  await click("Confirm & post");
  await click("Expenses");
  await check("$107.25");

  // A new bill always starts without a payer. Edits keep the chosen person.
  await page.setViewportSize({ width: 320, height: 568 });
  const createGroup = async (members) => {
    await click("New group");
    await page.getByLabel("Group name").fill("Home");
    await people.fill(members);
    await click("Create group");
  };
  const draft = async (label, value) => {
    await click("+ Add expense");
    await visibleActions();
    await description.fill(label);
    await amount.fill(value);
    assert.equal(await payer.inputValue(), "");
  };
  await createGroup("Person 1, Person 2");
  for (const [label, value] of [
    ["Water bill", "36"],
    ["Power", "48"],
  ]) {
    await draft(label, value);
    await amount.press("Enter");
    await click("Confirm & post");
    assert.ok(await dialog.isVisible());
    assert.ok(await payer.evaluate((select) => select.validity.valueMissing));
    await payer.selectOption("1");
    await assertDialog("Person 2 paid $" + value + ".00");
    await amount.press("Enter");
    assert.ok(await dialog.isVisible());
    await click("Confirm & post");
  }
  await click("Settle up");
  await check("Person 1 → Person 2");
  await check("$42.00");
  await click("Expenses");
  const repeat = page.getByLabel(/I confirm this is a separate transaction/);
  await click("Edit");
  assert.equal(await payer.inputValue(), "1");
  assert.ok(await repeat.isHidden());
  await description.fill("Power");
  await amount.fill("48.00");
  await click("Confirm edit");
  assert.ok(await repeat.isVisible());
  await click("Cancel");
  await draft("  WATER   Bill ", "36.00");
  await payer.selectOption("1");
  await click("Confirm & post");
  assert.ok(await repeat.isVisible());
  await visibleActions();
  assert.ok(
    await repeat.evaluate((input) => {
      const warning = input.closest("label").getBoundingClientRect();
      const fields = input.closest("#fields").getBoundingClientRect();
      return (
        input === document.activeElement &&
        warning.top >= fields.top &&
        warning.bottom <= fields.bottom
      );
    }),
  );
  await repeat.check();
  await page.locator("select[name=sign]").selectOption("-1");
  assert.ok(await repeat.isHidden());
  await page.locator("select[name=sign]").selectOption("1");
  assert.ok(!(await repeat.isChecked()));
  await repeat.check();
  await click("Confirm & post");
  await check("$120.00");
  await page.getByRole("button", { name: "Edit", exact: true }).last().click();
  await description.fill("Third bill");
  await page.getByRole("button", { name: "Confirm edit" }).press("Enter");
  await focusedRow("Third bill");
  await page
    .getByRole("button", { name: "Remove", exact: true })
    .last()
    .click();
  await click("Confirm removal");
  await focusedRow("Power");
  await check("$84.00");
  await click("Shared wallets");
  await page.locator("[name=wallet]").first().fill("Home");
  await page.locator("[name=wallet]").last().fill("HOME");
  await click("Save wallets");
  await click("Settle up");
  await check("All settled.");
  await check("Paid $84.00 · Share $84.00");
  await createGroup(
    Array.from({ length: 12 }, (_, i) => "Person " + (i + 1)).join(", "),
  );
  await draft("Dinner", "120.001");
  await amount.press("Enter");
  await assertDialog("Use an amount like");
  assert.ok(
    await page.locator("#amount-error").evaluate((el) => {
      const box = el.getBoundingClientRect();
      return (
        box.top >= 0 &&
        box.bottom <= el.parentElement.getBoundingClientRect().bottom
      );
    }),
  );
  await amount.fill("-4.00");
  await click("Confirm & post");
  await assertDialog("choose Refund");
  await amount.fill("120.01");
  assert.equal(await page.locator("#amount-error").innerText(), "");
  assert.equal(await page.locator("#error").innerText(), "");
  await payer.selectOption("11");
  await amount.press("Enter");
  await visibleActions();
  await click("Confirm & post");
  await check("Person 12 paid");
  await check("Person 1 $10.01 · Person 2 $10.00");
  await reset();
  for (const [width, height] of [
    [320, 568],
    [360, 780],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const id of ["B1", "B4"]) {
      await act(id, "Review");
      await visibleActions();
      await click("Cancel");
    }
  }
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(outgoing, []);
  assert.deepEqual(errors, []);
  console.log(
    "Mobile forms, payer, duplicates, replay, refunds, editing, wallet and settlement passed.",
  );
} finally {
  await browser?.close();
  server.close();
}
