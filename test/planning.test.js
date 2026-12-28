import test from "node:test";
import assert from "node:assert/strict";
import {
  personalBook,
  restore,
  monthly,
  journalVersion,
  reportKey,
} from "../web/journal.js";
import { group } from "../web/engine.js";
import { dashboard, breakdown, budgetProgress } from "../web/dashboard.js";
import {
  candidates,
  dueAt,
  recordCharge,
  scheduleReport,
  skipCharge,
  stopSchedule,
} from "../web/schedules.js";
import { changeCategory } from "../web/category-list.js";

const sub = (extra = {}) => ({
  id: 1,
  label: "Film club",
  kind: "subscription",
  amount: 1299,
  category: "Leisure",
  currency: "USD",
  frequency: "monthly",
  start: "2024-01-31",
  paused: false,
  skipped: [],
  ...extra,
});
const personal = (...schedules) => ({ ...personalBook(), schedules });
const charge = (date, extra = {}) => ({
  label: "Cinema",
  date,
  category: "Leisure",
  income: false,
  amount: 1299,
  payer: 0,
  participants: [0],
  currency: "USD",
  ...extra,
});
const limit = (category, amount, extra = {}) => ({
  category,
  limit: amount,
  currency: "USD",
  month: "2024-02",
  ...extra,
});
const load = (books, version = journalVersion) =>
  restore(JSON.stringify({ version, books }));

test("monthly, quarterly and yearly dates always return to the original billing day", () => {
  const dates = (s) => [0, 1, 2, 3, 4].map((i) => dueAt(s, i));
  assert.deepEqual(dates(sub()), [
    "2024-01-31",
    "2024-02-29",
    "2024-03-31",
    "2024-04-30",
    "2024-05-31",
  ]);
  assert.deepEqual(
    dates(sub({ start: "2023-01-31", frequency: "quarterly" })),
    ["2023-01-31", "2023-04-30", "2023-07-31", "2023-10-31", "2024-01-31"],
  );
  assert.deepEqual(dates(sub({ start: "2024-02-29", frequency: "yearly" })), [
    "2024-02-29",
    "2025-02-28",
    "2026-02-28",
    "2027-02-28",
    "2028-02-29",
  ]);
  assert.equal(dueAt(sub({ start: "2023-01-31" }), 1), "2023-02-28");
  assert.equal(dueAt(sub({ start: "9999-12-31" }), 1), null);
});

test("weekly schedules cross daylight saving and month boundaries without moving dates", () => {
  const s = sub({ start: "2024-03-03", frequency: "weekly" });
  const me = personal(s);
  const report = scheduleReport([me], "2024-03", "2024-03-17");
  assert.deepEqual(
    report.items.map((i) => i.due),
    ["2024-03-03", "2024-03-10", "2024-03-17", "2024-03-24", "2024-03-31"],
  );
  assert.equal(report.pending.get("USD"), 5 * 1299);
  assert.equal(report.annual.get("USD"), 52 * 1299);
  assert.equal(report.dueCount, 3);
  s.frequency = "fortnightly";
  assert.equal(
    scheduleReport([me], "2024-04", "2024-03-17").items[0].due,
    "2024-04-14",
  );
  s.start = "0001-01-01";
  assert.equal(
    scheduleReport([me], "9999-12", "9999-12-31").schedules[0].next,
    null,
  );
  assert.equal(monthly([me], "2024-03").spent, 0);
});

test("forecasts stay outside spending, track late and skipped renewals and never mix currencies", () => {
  const s = sub();
  const me = personal(
    s,
    sub({ id: 2, amount: 3000, currency: "EUR", frequency: "quarterly" }),
    sub({ id: 3, kind: "bill", amount: 5000 }),
    sub({ id: 4, paused: true }),
  );
  const report = () => scheduleReport([me], "2024-02", "2024-03-11");
  assert.equal(report().subscriptions, 2);
  assert.deepEqual(
    [...report().annual],
    [
      ["USD", 15588],
      ["EUR", 12000],
    ],
  );
  assert.deepEqual([...report().pending], [["USD", 6299]]);
  assert.equal(report().dueCount, 5);
  assert.equal(report().oldest.due, "2024-01-31");
  assert.equal(report().schedules[0].next, "2024-03-31");
  assert.equal(monthly([me], "2024-02", "USD", true).missing, 0);
  skipCharge([me], s, "2024-02-29");
  assert.equal(report().pending.get("USD"), 5000);
  assert.equal(report().dueCount, 4);
  assert.throws(() => skipCharge([me], s, "2024-02-29"));
  assert.throws(() =>
    recordCharge([me], s, "2024-02-29", charge("2024-02-28")),
  );
  s.paused = true;
  assert.equal(report().annual.has("USD"), false);
  assert.equal(report().subscriptions, 1);
  assert.throws(() => recordCharge([me], s, s.start, charge(s.start)));
  assert.deepEqual(load([me]), [me]);
});

test("a receipt on a different date links only on confirmation and cannot be counted twice", () => {
  const s = sub({ start: "2024-03-01" }),
    me = personal(s);
  const paid = charge("2024-02-28", {
    origins: [{ kind: "card", ref: "Q", scope: "Sample" }],
  });
  me.entries.push(
    paid,
    charge(paid.date, { amount: -1299 }),
    charge(paid.date, { currency: "EUR" }),
    charge(paid.date, { income: true }),
    charge("2024-02-01"),
  );
  assert.deepEqual(candidates(me, s, s.start, s.start, 1299), [paid]);
  const fields = charge(s.start);
  assert.throws(() => recordCharge([me], s, s.start, fields));
  assert.throws(() =>
    recordCharge([me], s, s.start, { ...fields, existing: me.entries[1] }),
  );
  recordCharge([me], s, s.start, { ...fields, existing: paid });
  assert.equal(me.entries.length, 5);
  assert.deepEqual(paid.occurrence, { id: 1, due: s.start });
  assert.equal(monthly([me], "2024-03").spent, 0);
  assert.throws(() =>
    recordCharge([me], s, s.start, { ...fields, separate: true }),
  );
  const [saved] = load([me]);
  assert.equal(saved.entries[0].origins[0].ref, "Q");
  saved.entries.shift();
  assert.equal(
    scheduleReport([saved], "2024-03", "2024-03-02").pending.get("USD"),
    1299,
  );
});

test("price edits and group moves keep past purchases and occurrence identity intact", () => {
  const s = sub(),
    me = personal(s),
    trip = group("Trip", ["Me", "Guest"]);
  trip.me = 1;
  const books = [me, trip];
  assert.throws(() =>
    recordCharge(books, s, s.start, charge(s.start), "2024-01-30"),
  );
  const first = recordCharge(
    books,
    s,
    s.start,
    charge("2024-02-02", { amount: 1001 }),
  );
  s.amount = 1500;
  trip.entries.push({ ...me.entries.pop(), participants: [0, 1] });
  assert.equal(first.amount, 1001);
  assert.deepEqual(load(books), books);
  const report = scheduleReport(books, "2024-01", "2024-02-10");
  assert.equal(report.items[0].state, "recorded");
  assert.equal(report.schedules[0].next, "2024-02-29");
  assert.equal(monthly(books, "2024-02").spent, 500);
  assert.throws(() => recordCharge(books, s, s.start, charge(s.start)));
  stopSchedule(books, s);
  assert.equal(trip.entries[0].occurrence, undefined);
  assert.equal(monthly(books, "2024-02").spent, 500);
  assert.deepEqual(load(books), books);
});

test("category budgets reflect converted personal shares and withhold comparisons for partial reports", () => {
  const me = personal(sub()),
    trip = group("Trip", ["Me", "Guest"]);
  trip.me = 0;
  trip.entries.push(
    charge("2024-02-03", { participants: [0, 1], payer: 1, amount: 2000 }),
  );
  me.entries.push(
    charge("2024-02-04", { amount: 400, currency: "EUR" }),
    charge("2024-02-07", { amount: -200 }),
  );
  me.categoryBudgets = [
    limit("Leisure", 1000),
    limit("Home", 3456),
    limit("Home", 20, { currency: "EUR" }),
    limit("Home", 100, { month: "2024-03" }),
  ];
  const books = [me, trip];
  const local = dashboard(books, "2024-02");
  assert.match(breakdown(local), /\$2.00 left/);
  assert.match(breakdown(local), /\$34.56 left/);
  assert.match(
    breakdown(dashboard(books, "2024-02", true)),
    /comparison pending/,
  );
  assert.doesNotMatch(
    breakdown(dashboard(books, "2024-02", true)),
    / left| over/,
  );
  me.reportRates[reportKey("2024-02-04", "EUR", "USD")] = {
    exchange: { from: "EUR", to: "USD", rate: "1.2" },
  };
  assert.match(breakdown(dashboard(books, "2024-02", true)), /\$2.80 over/);
  assert.match(budgetProgress(-2300, 1000, "USD"), /\$10.00 left/);
  assert.deepEqual(load(books), books);
});

test("rename updates limits and schedules without overwriting a destination budget on removal", () => {
  const s = sub({ category: "Pets" }),
    me = personal(s);
  me.customCategories.push("Pets");
  me.categoryBudgets = [
    limit("Pets", 1000),
    limit("Food", 2000),
    limit("Pets", 200, { month: "2024-03" }),
  ];
  changeCategory([me], "Pets", 'Vet: "Clinic"');
  assert.equal(s.category, 'Vet: "Clinic"');
  assert.equal(me.categoryBudgets[2].category, s.category);
  assert.deepEqual(load([me]), [me]);
  changeCategory([me], s.category, "Food", true);
  assert.equal(s.category, "Food");
  assert.deepEqual(me.categoryBudgets, [limit("Food", 2000)]);
});

test("format 5 migrates empty plans and format 6 rejects invalid schedules, budgets and links", () => {
  const old = personalBook();
  delete old.schedules;
  delete old.categoryBudgets;
  assert.deepEqual(load([old], 5), [personalBook()]);
  const me = personal(sub());
  me.categoryBudgets = [limit("Leisure", 500)];
  recordCharge([me], me.schedules[0], "2024-01-31", charge("2024-01-31"));
  assert.throws(() => load([me], 5));
  for (const edit of [
    (m) => delete m.schedules,
    (m) => m.schedules.push(sub()),
    (m) => (m.schedules[0].frequency = "constructor"),
    (m) => (m.schedules[0].start = "2024-02-31"),
    (m) => (m.schedules[0].amount = 0.1),
    (m) => (m.schedules[0].paused = "no"),
    (m) => (m.schedules[0].category = "Unknown"),
    (m) => (m.schedules[0].skipped = ["2024-01-31"]),
    (m) => (m.schedules[0].skipped = ["2024-02-01"]),
    (m) => (m.schedules[0].skipped = ["2024-02-29", "2024-02-29"]),
    (m) => (m.entries[0].occurrence.id = 9),
    (m) => (m.entries[0].occurrence.due = "2024-02-01"),
    (m) => m.entries.push(m.entries[0]),
    (m) => (m.entries[0].currency = "EUR"),
    (m) => m.categoryBudgets.push(limit("Leisure", 100)),
    (m) => (m.categoryBudgets[0].month = "2023-13"),
    (m) => (m.categoryBudgets[0].category = "Unknown"),
    (m) => (m.categoryBudgets[0].limit = -1),
  ]) {
    const copy = structuredClone(me);
    edit(copy);
    assert.throws(() => load([copy]), String(edit));
  }
});
