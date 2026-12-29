import test from "node:test";
import assert from "node:assert/strict";
import { bankRows } from "../web/bank.js";
import { suggestCategory } from "../web/categories.js";
import { related, findPosted, sourceOf } from "../web/imports.js";

test("Signed CSV uses explicit direction and keeps quoted fields and reference matches", () => {
  const csv =
    '\uFEFFDate,Description,Amount,Currency,Reference,Status\r\n2026-02-01,"Shop, ""east""","-1,200.45",USD,Q1,posted\r\n2026-02-02,Credit,3.25,USD,Q2,pending';
  assert.throws(() => bankRows(csv), /negative or positive/);
  const [a, b] = bankRows(csv, { direction: "negative" });
  assert.equal(a.label, 'Shop, "east"');
  assert.equal(a.amount, 120045);
  assert.equal(b.amount, -325);
  assert.equal(b.status, "pending");
  assert.equal(bankRows(csv, { direction: "positive" })[0].amount, -120045);
  assert.equal(related(a, [a, { ...a }]).length, 1);
  assert.equal(
    findPosted(a, [{ entries: [{ origins: [sourceOf(a)] }] }])[0].exact,
    true,
  );
});
test("Spanish separate amounts, local dates, pending status and explicit currency", () => {
  const [a, b] = bankRows(
    "Fecha;Descripción;Débito;Crédito;Estado\n03/04/2026;Té;2,55;;Contabilizado\n04/04/2026;Abono;0,00;2,55;Pendiente",
    { order: "dmy", currency: "EUR" },
  );
  assert.equal(a.date, "2026-04-03");
  assert.equal(a.amount, 255);
  assert.equal(b.amount, -255);
  assert.equal(b.status, "pending");
  const row = bankRows("Date\tMerchant\tAmount\n04/20/2026\tBus\t-3.50", {
    order: "mdy",
    direction: "negative",
    currency: "USD",
  })[0];
  assert.equal(row.status, "unknown");
});
test("Invalid CSV fails as a whole", () => {
  const options = { direction: "negative", currency: "USD" };
  for (const bad of [
    "2026-02-30,Shop,-2",
    "2026-02-15,Shop,1.234",
    "2026-02-15,Shop,0",
    '2026-02-15,"Shop,-3',
    "2026-02-15,Shop,3,extra",
  ]) {
    assert.throws(() =>
      bankRows("Date,Description,Amount\n2026-02-10,Tea,-5\n" + bad, options),
    );
  }
  assert.throws(() =>
    bankRows("Date,Description,Debit,Credit\n2026-01-03,Test,3,5", options),
  );
  assert.throws(() =>
    bankRows(
      "Date,Description,Amount,Status\n2026-01-03,Test,3,reversed",
      options,
    ),
  );
  assert.throws(() =>
    bankRows(
      "Date,Description,Amount\n" + "2026-01-03,Test,3\n".repeat(101),
      options,
    ),
  );
});
test("Merchant variation needs two consistent purchases and leaves distinct branches alone", () => {
  const entry = { label: "POS Lúmen #123", amount: 450, category: "Pets" };
  const next = { ...entry, label: "Lumen REF 876" };
  assert.equal(suggestCategory("Lumen", [], [entry]), null);
  const result = suggestCategory("Lumen", [], [entry, next]);
  assert.equal(result.category, "Pets");
  assert.match(result.reason, /2 previous purchases/);
  for (const changed of [
    { category: "Home" },
    { amount: -50 },
    { income: true },
    { label: "Lumen 2" },
  ])
    assert.equal(
      suggestCategory("Lumen", [], [entry, { ...next, ...changed }]),
      null,
    );
  assert.equal(suggestCategory("Lumen", [], [entry, next], entry), null);
});

test("An empty final credit column in a tab-separated file stays aligned", () => {
  const [item] = bankRows(
    "Date\tMerchant\tDebit\tCredit\n2026-05-01\tTea\t5.50\t\n",
    { currency: "USD" },
  );
  assert.equal(item.amount, 550);
});
