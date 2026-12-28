import test from "node:test";
import assert from "node:assert/strict";
import { group, settle } from "../web/engine.js";
import { personalBook, reportKey, budgetKey, restore } from "../web/journal.js";
import {
  shiftMonth,
  dashboard,
  overview,
  breakdown,
} from "../web/dashboard.js";
import { suggestCategory } from "../web/categories.js";
import { money } from "../web/money.js";

const month = "2026-12";
const date = month + "-20";
const purchase = (amount, extra = {}) => ({
  amount,
  date,
  label: "Lunch",
  category: "Food",
  currency: "USD",
  payer: 0,
  participants: [0],
  income: false,
  ...extra,
});
const eur = { from: "EUR", to: "USD", rate: "1.1" };
const cop = { from: "USD", to: "COP", rate: "4000" };

test("six-month spending distinguishes no entries, refunds, income and a net-zero category", () => {
  const me = personalBook();
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth(month, 1), "2027-01");
  assert.equal(shiftMonth("0001-01", -1), null);
  assert.equal(shiftMonth("9999-12", 1), null);
  me.entries.push(
    purchase(20000, { date: "2026-11-28" }),
    purchase(240000, { income: true }),
    purchase(15000, { category: "Shopping" }),
    purchase(-15000, { category: "Shopping" }),
    purchase(-20000),
  );
  me.budgets[budgetKey(month, "USD")] = 30000;
  const d = dashboard([me], month);
  assert.deepEqual(
    d.trend.map((r) => r.month),
    ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"],
  );
  assert.equal(d.spent, -20000);
  assert.equal(d.net, 260000);
  assert.equal(d.change, -40000);
  assert.equal(dashboard([me], "2026-11").change, null);
  assert.deepEqual(d.breakdown[0], {
    category: "Shopping",
    total: 0,
    refunds: 15000,
    gross: 15000,
  });
  assert.match(breakdown(d), /\$150.00 spent · \$150.00 refunded/);
  assert.match(overview(d), /\$300.00 left · \$300.00 budget/);
  assert.equal(money(130950, "USD"), "$1,309.50");
  assert.throws(() => dashboard([me], "2026-13"));
});

test("a three-currency trip reports its exact $83 share once and compares it with the USD budget", () => {
  const me = personalBook(),
    trip = group("Weekend", ["Me", "Guest 1", "Guest 2"], "USD", true);
  trip.me = 0;
  trip.entries.push(
    purchase(42000000, {
      label: "Hotel",
      currency: "COP",
      category: "Travel",
      participants: [0, 1, 2],
      exchange: cop,
    }),
    purchase(9000, {
      label: "Tour",
      currency: "EUR",
      category: "Leisure",
      payer: 1,
      participants: [0, 1, 2],
      exchange: eur,
    }),
    purchase(3000, {
      label: "Taxi",
      category: "Transport",
      payer: 2,
      participants: [0, 2],
    }),
  );
  me.reportRates[reportKey(date, "COP", "USD")] = {
    exchange: { ...cop, rate: "2000" },
  };
  const books = [me, trip];
  const expected = settle(trip);
  const combined = dashboard(books, month, true);
  assert.equal(dashboard(books, month).spent, 1500);
  assert.equal(combined.spent, 8300);
  assert.equal(combined.spent, expected.rows[0].share);
  assert.equal(combined.paid, 10500);
  assert.equal(combined.activity.length, 3);
  assert.equal(combined.categories.get("Leisure"), 3300);
  me.budgets[budgetKey(month, "USD")] = 15000;
  me.entries.push(
    purchase(650),
    purchase(7420),
    purchase(1800),
    purchase(-2500),
    purchase(50000, { income: true }),
  );
  const d = dashboard(books, month, true);
  assert.equal(d.spent, 15670);
  assert.equal(d.net, 34330);
  assert.match(overview(d), /\$6.70 over/);
  assert.match(overview(dashboard(books, month)), /\$61.30 left/);
  assert.deepEqual(settle(trip), expected);
  trip.me = null;
  assert.equal(dashboard(books, month, true).spent, 7370);
});

test("a report converts fractional shares before rounding even outside a travel group", () => {
  const me = personalBook();
  me.viewCurrency = "COP";
  const book = group("Trip", ["A", "B"]);
  book.me = 1;
  book.entries.push(purchase(1, { participants: [0, 1] }));
  const key = reportKey(date, "USD", "COP");
  assert.equal(dashboard([me, book], month, true).missing, 1);
  me.reportRates[key] = { exchange: cop };
  assert.equal(dashboard([me, book], month, true).spent, 2000);
  assert.equal(dashboard([me, book], month).spent, 0);
});

test("report rates cover only their pair and day, leave stored expenses alone and suppress partial comparisons", () => {
  const me = personalBook();
  const foreign = (n, day = date) =>
    purchase(n, { currency: "EUR", date: day });
  me.entries.push(
    purchase(500),
    foreign(500),
    foreign(-100),
    { ...foreign(20000), income: true },
    foreign(300, "2026-11-30"),
  );
  const before = structuredClone(me.entries);
  const missing = dashboard([me], month, true);
  assert.equal(missing.missing, 3);
  assert.equal(missing.spent, 500);
  assert.equal(missing.net, null);
  assert.match(overview(missing), /Partial totals/);
  const key = reportKey(date, "EUR", "USD");
  me.reportRates[key] = { exchange: eur, rateSource: "frankfurter" };
  const loaded = restore(JSON.stringify({ version: 4, books: [me] }));
  assert.deepEqual(loaded, [me]);
  const d = dashboard(loaded, month, true);
  assert.deepEqual(
    [d.spent, d.paid, d.income, d.net, d.missing, d.change],
    [940, 940, 22000, 21060, 0, null],
  );
  assert.equal(d.trend.at(-2).missing, 1);
  assert.deepEqual(me.entries, before);
  assert.equal(dashboard(loaded, month).spent, 500);
  me.reportRates[key] = { exchange: { ...eur, rate: "99999999" } };
  // Only the one-euro refund still fits the supported amount range.
  assert.equal(dashboard([me], month, true).missing, 2);
  for (const change of [
    { exchange: cop },
    { exchange: { ...eur, rate: "0" } },
    { exchange: eur, rateSource: "arbitrary" },
  ]) {
    me.reportRates[key] = change;
    assert.throws(() => restore(JSON.stringify({ version: 4, books: [me] })));
  }
  delete me.reportRates;
  assert.deepEqual(
    restore(JSON.stringify({ version: 4, books: [me] }))[0].reportRates,
    {},
  );
});

test("a saved report remembers the view and uses the same quote in either direction on that day", () => {
  const me = personalBook();
  me.combined = true;
  me.viewCurrency = "EUR";
  const key = reportKey(date, "EUR", "USD");
  me.reportRates[key] = { exchange: eur };
  me.entries.push(
    purchase(1100),
    purchase(300, { currency: "EUR" }),
    purchase(1100, { date: "2026-12-19" }),
  );
  const read = () => restore(JSON.stringify({ version: 4, books: [me] }));
  const books = read();
  assert.equal(books[0].combined, true);
  const report = dashboard(books, month, books[0].combined);
  assert.equal(report.spent, 1300);
  assert.equal(report.activity.find((r) => r.quote).key, key);
  assert.equal(report.missing, 1);
  me.combined = false;
  assert.equal(read()[0].combined, false);
  me.combined = "false";
  assert.throws(read);
});

test("common plurals can use known category words without guessing unknown stems", () => {
  for (const [word, expected] of [
    ["Restaurantes centro", "Food"],
    ["Cafés especiales", "Food"],
    ["Supermercados barrio", "Food"],
    ["Farmacias del ahorro", "Health"],
    ["Gasolinera", "Transport"],
    ["Hoteles centro", "Travel"],
    ["Taxis aeropuerto", "Transport"],
    ["Local bakeries", "Food"],
    ["Farmacias y restaurantes", undefined],
    ["Cargos varios", undefined],
  ])
    assert.equal(suggestCategory(word)?.category, expected, word);
});

test("English and Spanish category model checks receipt text, declines ties and respects conflicts", () => {
  for (const [text, category] of [
    ["Morning coffee", "Food"],
    ["Hotel del Mar", "Travel"],
    ["Jacket refund", "Shopping"],
    ["Bus to downtown", "Transport"],
    ["Dentist appointment", "Health"],
    ["monthly rent", "Home"],
    ["Museo municipal", "Leisure"],
    ["Farmacia del Norte", "Health"],
    ["Panadería central", "Food"],
    ["Metro en el centro", "Transport"],
    ["Vuelo internacional", "Travel"],
    ["Arriendo", "Home"],
    ["Zapatos escolares", "Shopping"],
    ["Movie tickets", "Leisure"],
  ])
    assert.equal(suggestCategory(text)?.category, category, text);
  assert.equal(
    suggestCategory("Receipt", ["Pan de maíz", "Fruta surtida", "Café molido"])
      ?.category,
    "Food",
  );
  for (const text of [
    "",
    "Card 123",
    "Unexpected charge",
    "Coffee and taxi",
    "Hotel restaurant",
  ])
    assert.equal(suggestCategory(text), null);
  const first = purchase(123, { label: "Corner spot", category: "Home" });
  assert.equal(suggestCategory("corner  SPOT", [], [first])?.category, "Home");
  assert.equal(suggestCategory("corner spot", [], [first], first), null);
  assert.equal(
    suggestCategory("corner spot", [], [{ ...first, income: true }]),
    null,
  );
  assert.equal(
    suggestCategory(
      "corner spot",
      [],
      [first, { ...first, category: "Travel" }],
    ),
    null,
  );
});
