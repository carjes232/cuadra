import { test } from "node:test";
import assert from "node:assert/strict";
import {
  group,
  settle,
  settlementFor,
  allocation,
  possibleRepeat,
} from "../web/engine.js";
import { convertTotal, quoteRate } from "../web/exchange.js";
import { monthly, personalBook, restore } from "../web/journal.js";
import { parseImport, reviewPlan, findPosted } from "../web/imports.js";
import { example } from "../web/inbox-example.js";

const people = ["A", "B", "C"];
const travel = (base = "USD") => ({
  ...group("Trip", people, base, true),
  me: 0,
});
const usdCop = { from: "USD", to: "COP", rate: "4000" };
const eurUsd = { from: "EUR", to: "USD", rate: "1.5" };
const expense = (amount, currency = "COP", exchange = usdCop) => ({
  category: "Travel",
  date: "2026-09-16",
  label: "Market",
  payer: 0,
  participants: [0, 1, 2],
  income: false,
  amount,
  currency,
  exchange,
});
const line = (amount, participants) => ({
  label: "Item",
  amount,
  participants,
});

test("direct and inverse rates use exact decimal arithmetic and round half away from zero", () => {
  const inverse = { from: "COP", to: "USD", rate: quoteRate("0,00025") };
  assert.equal(quoteRate(" 1,0500 "), "1.0500");
  for (const quote of [usdCop, inverse]) {
    assert.equal(convertTotal(4990000, "COP", "USD", quote), 1248);
    assert.equal(convertTotal(4989999, "COP", "USD", quote), 1247);
    assert.equal(convertTotal(-4990000, "COP", "USD", quote), -1248);
    assert.equal(convertTotal(1, "USD", "COP", quote), 4000);
    assert.deepEqual(settlementFor(travel(), expense(4990000, "COP", quote)), {
      amount: 1248,
      shares: [416, 416, 416],
    });
  }
  // A binary floating-point product can round this value down.
  assert.equal(
    convertTotal(100, "EUR", "USD", { ...eurUsd, rate: "1.005" }),
    101,
  );
  assert.equal(
    convertTotal(9999999999, "EUR", "USD", { ...eurUsd, rate: "0.9999999999" }),
    9999999998,
  );
});

test("split exact amounts before conversion, including signed discounts and distinct item subsets", () => {
  const cop = travel("COP");
  const dinner = expense(1001, "USD");
  assert.deepEqual(allocation(3, dinner), [334, 334, 333]);
  assert.deepEqual(settlementFor(cop, dinner), {
    amount: 4004000,
    shares: [1334667, 1334667, 1334666],
  });
  cop.me = 1;
  cop.entries.push({ ...dinner, amount: 1, participants: [0, 1] });
  const month = monthly([personalBook(), cop], "2026-09", "USD");
  assert.equal(month.spent, 0);
  assert.equal(month.activity.length, 1);
  assert.equal(settle(cop).rows[1].share, 2000);
  const trip = travel();
  for (const sign of [1, -1]) {
    const discounted = {
      ...expense(41 * sign, "EUR", eurUsd),
      participants: [0, 1],
      items: [line(101 * sign, [0, 1]), line(-60 * sign, [1])],
    };
    assert.deepEqual(settlementFor(trip, discounted), {
      amount: 62 * sign,
      shares: [76 * sign, -14 * sign, 0],
    });
  }
  const tiny = {
    ...expense(2, "EUR", eurUsd),
    items: [line(1, [0, 1]), line(1, [0, 2])],
  };
  assert.deepEqual(settlementFor(trip, tiny), { amount: 3, shares: [1, 1, 1] });
  assert.deepEqual(
    settlementFor(trip, {
      ...expense(-1, "EUR", eurUsd),
      participants: [0, 1],
    }),
    { amount: -2, shares: [-1, -1, 0] },
  );
});

test("converted shares, refunds and wallets reconcile for varying line splits and rates", () => {
  const trip = travel();
  for (let i = 1; i <= 250; i++) {
    const rate = (i % 2 ? "0." : "7.") + String(i).padStart(3, "0");
    const purchase = {
      ...expense(100 + i, "EUR", { ...eurUsd, rate }),
      items: [line(150 + i, [2, 0, 1]), line(-55, [0]), line(5, [1, 2])],
    };
    if (i < 5 && i % 2) continue; // sub-cent amounts are tested separately
    const reverse = {
      ...purchase,
      amount: -purchase.amount,
      items: purchase.items.map((row) => ({ ...row, amount: -row.amount })),
    };
    const { amount, shares } = settlementFor(trip, purchase);
    assert.equal(
      shares.reduce((sum, n) => sum + n, 0),
      amount,
    );
    const result = settle({ ...trip, entries: [purchase, reverse] });
    assert.equal(result.total, 0);
    assert.deepEqual(result.transfers, []);
    assert.deepEqual(
      result.rows.map((r) => r.net),
      [0, 0, 0],
    );
  }
  trip.wallets = ["One", "One", ""];
  const first = expense(4990000);
  const second = expense(600, "EUR", eurUsd);
  const same = { ...expense(300, "USD"), payer: 2 };
  delete same.exchange;
  trip.entries = [first, second, same];
  assert.equal(settle(trip).total, 2448);
  assert.deepEqual(settle(trip).transfers, [
    { from: "C", to: "Wallet · One", amount: 516 },
  ]);
  const books = [personalBook(), trip];
  assert.equal(monthly(books, "2026-09", "USD").spent, 100);
  assert.equal(monthly(books, "2026-09", "COP").spent, 1663334);
  assert.equal(monthly(books, "2026-09", "EUR").spent, 200);
  first.exchange = { ...usdCop, rate: "5000" };
  assert.equal(settle(trip).total, 2198);
  assert.equal(second.exchange.rate, "1.5");
  assert.equal(monthly(books, "2026-09", "COP").spent, 1663334);
});

test("an invalid or stale quote never reaches settlement", () => {
  for (const value of [
    "",
    0,
    null,
    "0",
    "-1",
    "0,000",
    "Infinity",
    "1e3",
    "1,234.56",
    "1 000",
    "1.11111111111",
    "100000000",
    "03",
  ]) {
    assert.throws(() => quoteRate(value));
  }
  const book = travel();
  for (const exchange of [
    undefined,
    null,
    {},
    42,
    { ...usdCop, from: "EUR" },
    { ...usdCop, to: "USD" },
    { ...usdCop, rate: "1,5" },
    { ...usdCop, rate: 1.5 },
    { ...usdCop, source: "image" },
  ]) {
    assert.throws(() =>
      settle({ ...book, entries: [{ ...expense(4500), exchange }] }),
    );
  }
  assert.throws(() => settlementFor(book, expense(1)), /zero/);
  assert.throws(
    () => settlementFor(travel("COP"), expense(9999999999, "USD")),
    /exceeds/,
  );
  assert.throws(() => settlementFor(book, expense(10, "USD")), /does not use/);
  assert.throws(
    () =>
      settlementFor(personalBook(), { ...expense(1200), participants: [0] }),
    /does not use/,
  );
  assert.throws(
    () => settlementFor(group("Table", people), expense(10000)),
    /group uses USD/,
  );
});

test("travel rates survive reload and legacy journals cannot acquire hidden conversions", () => {
  const trip = travel();
  trip.entries.push(expense(4990000));
  const books = [personalBook(), trip];
  const load = (books, version = 4) =>
    restore(JSON.stringify({ version, books }));
  assert.deepEqual(load(books), books);
  for (const change of [
    ([, b]) => delete b.entries[0].exchange,
    ([, b]) => (b.entries[0].currency = "USD"),
    ([, b]) => (b.entries[0].exchange.rate = "0"),
    ([, b]) => (b.entries[0].exchange.to = "CAD"),
    ([, b]) => (b.travel = false),
    ([, b]) => (b.travel = "yes"),
    ([me]) => me.entries.push({ ...expense(4990000), participants: [0] }),
  ]) {
    const copy = structuredClone(books);
    change(copy);
    assert.throws(() => load(copy));
  }
  assert.throws(() => load(books, 3));
  const old = structuredClone(books);
  delete old[1].travel;
  delete old[1].entries[0].exchange;
  old[1].currency = "COP";
  const restored = load(old, 3);
  assert.equal(restored[1].travel, false);
  assert.equal(settle(restored[1]).total, 4990000);
});

test("imported suggestions cannot supply rates and duplicate checks remain in original units", () => {
  const injected = structuredClone(example);
  injected.documents[0].exchange = usdCop;
  assert.throws(() => parseImport(JSON.stringify(injected)), /Unexpected/);
  const [receipt, posted] = parseImport(JSON.stringify(example));
  const trip = travel("COP");
  const books = [personalBook(), trip];
  const fields = {
    label: receipt.label,
    amount: "54.00",
    date: receipt.date,
    currency: receipt.currency,
    type: "expense",
    payer: 0,
    category: "Travel",
    items: receipt.items.map((item) => ({
      ...item,
      amount: (item.amount / 100).toFixed(2),
      participants: [0, 1],
    })),
  };
  assert.throws(
    () => reviewPlan(receipt, fields, trip, books, []),
    /exchange rate/,
  );
  const { entry, links } = reviewPlan(
    receipt,
    { ...fields, exchange: usdCop },
    trip,
    books,
    [receipt, posted],
  );
  assert.deepEqual(links, [posted]);
  trip.entries.push(entry);
  assert.equal(settle(trip).total, 21600000);
  assert.equal(findPosted(receipt, books)[0].exact, true);
  assert.equal(
    findPosted({ ...posted, amount: 21600000, currency: "COP" }, books).length,
    0,
  );
  assert.ok(
    possibleRepeat(
      { ...entry, exchange: { ...usdCop, rate: "3999" } },
      trip.entries,
    ),
  );
  assert.throws(
    () => reviewPlan(receipt, { ...fields, exchange: usdCop }, trip, books, []),
    /already recorded/,
  );
  assert.deepEqual(restore(JSON.stringify({ version: 4, books })), books);
});
