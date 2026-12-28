import test from "node:test";
import assert from "node:assert/strict";
import {
  personalBook,
  restore,
  journalVersion,
  monthly,
} from "../web/journal.js";
import { group } from "../web/engine.js";
import { detectRecurring, stopTracking } from "../web/detection.js";
import {
  dueAt,
  recordCharge,
  scheduleReport,
  validateSchedule,
} from "../web/schedules.js";
const dates = ["2025-11-30", "2025-12-31", "2026-01-31"];
const today = "2026-02-08";
const book = (
  label = "Movie club",
  days = dates,
  amounts = [999, 999, 1199],
) => ({
  ...personalBook(),
  entries: days.map((date, i) => ({
    date,
    label,
    amount: amounts[i] ?? 999,
    currency: "USD",
    category: "Leisure",
    income: false,
    payer: 0,
    participants: [0],
  })),
});
const hint = (me, day = today) => detectRecurring([me], day)[0];
const schedule = (extra = {}) => ({
  id: 1,
  kind: "subscription",
  label: "Movie club",
  currency: "USD",
  category: "Leisure",
  amount: 999,
  frequency: "monthly",
  start: "2025-11-30",
  skipped: [],
  paused: false,
  ...extra,
});
const load = (books, version = journalVersion) =>
  restore(JSON.stringify({ version, books }));

test("out-of-order purchases show their evidence and price step without altering the journal", () => {
  const me = book();
  me.entries[0].label = "  MOVIE   CLUB ";
  me.entries[1].label = "Movie-Club";
  me.entries.reverse();
  const before = structuredClone(me);
  const h = hint(me);
  assert.equal(h.kind, "subscription");
  assert.equal(h.increase, 200);
  assert.deepEqual(
    h.rows.map((e) => e.date),
    dates,
  );
  assert.equal(h.start, "2026-02-28");
  assert.equal(h.billingDay, 31);
  assert.equal(h.frequency, "monthly");
  assert.deepEqual(me, before);
  assert.equal(hint(me, "2026-07-02").start, "2026-07-31");
  assert.equal(hint(me, "2026-07-02").next, "2026-02-28");
  assert.equal(hint(book("Studio club", dates, [999, 1199, 999])).increase, 0);
});

test("weekly through yearly schedules fit consecutive dates, including leap days and weekend shifts", () => {
  for (const [days, frequency, next] of [
    [["2026-01-04", "2026-01-11", "2026-01-18"], "weekly", "2026-01-25"],
    [["2026-01-04", "2026-01-18", "2026-02-01"], "fortnightly", "2026-02-15"],
    [["2026-01-15", "2026-02-16", "2026-03-14"], "monthly", "2026-04-15"],
    [["2025-07-31", "2025-10-31", "2026-01-31"], "quarterly", "2026-04-30"],
    [["2024-02-29", "2025-02-28", "2026-02-28"], "yearly", "2027-02-28"],
  ]) {
    const h = hint(book("Internet", days), days.at(-1));
    assert.equal(h.frequency, frequency);
    assert.equal(h.start, next);
  }
  const h = hint(
    book(
      "Electricity bill",
      ["2026-01-05", "2026-02-06", "2026-03-04"],
      [3819, 4200, 3732],
    ),
    "2026-03-05",
  );
  assert.equal(h.kind, "bill");
  assert.equal(h.increase, 0);
});

test("bilingual text helps distinguish subscriptions, bills and regular shopping trips", () => {
  for (const [label, kind] of [
    ["Suscripción de música", "subscription"],
    ["Cuota del gimnasio", "subscription"],
    ["MONTHLY RENT", "bill"],
    ["Factura de electricidad", "bill"],
    ["Film streaming", "subscription"],
    ["Studio North", "bill"],
  ])
    assert.equal(hint(book(label))?.kind, kind, label);
  for (const label of [
    "Metro ride",
    "Coffee",
    "Taxi",
    "Almuerzo",
    "Pasaje de metro",
    "Transfer",
    "Groceries",
    "compra",
    "9876",
  ])
    assert.equal(hint(book(label)), undefined, label);
});

test("avoid mixing descriptions, currencies, non-purchases, future rows or duplicated dates", () => {
  for (const change of [
    (e) => (e.currency = "EUR"),
    (e) => (e.label = "Movie club 2"),
    (e) => (e.income = true),
    (e) => (e.amount = -999),
    (e) => (e.amount = 0),
    (e) => (e.date = "2026-03-01"),
    (e) => (e.date = "2026-01-31"),
    (e) => (e.date = "2025-12-12"),
  ]) {
    const me = book();
    change(me.entries[1]);
    assert.equal(hint(me), undefined, String(change));
  }
  const me = book();
  me.entries.push({ ...me.entries[1] });
  assert.equal(hint(me), undefined);
  const fares = book(
    "CityLine",
    Array.from(
      { length: 27 },
      (_, i) => "2026-01-" + String(i + 1).padStart(2, "0"),
    ),
  );
  assert.equal(hint(fares), undefined);
  const originals = book();
  originals.entries.pop();
  originals.entries[0].origins = [{ kind: "receipt" }, { kind: "card" }];
  const trip = group("Trip", ["Me", "Guest"]);
  trip.me = 0;
  trip.entries = book().entries;
  assert.deepEqual(detectRecurring([originals, trip], today), []);
  const both = book();
  both.entries.push(...book().entries.map((e) => ({ ...e, currency: "COP" })));
  assert.deepEqual(
    detectRecurring([both], today)
      .map((h) => h.latest.currency)
      .sort(),
    ["COP", "USD"],
  );
});

test("existing and paused schedules suppress new suggestions, including after a rename", () => {
  const me = book();
  const s = schedule({
    label: "Cinema",
    patternLabel: "Movie club",
    start: "2026-02-28",
    billingDay: 31,
  });
  me.schedules.push(s);
  assert.equal(hint(me), undefined);
  s.paused = true;
  s.start = "2025-11-30";
  delete s.billingDay;
  assert.equal(hint(me), undefined);
  s.paused = false;
  me.entries[2].amount = 999;
  assert.equal(hint(me), undefined);
  me.entries[2].occurrence = { id: 1, due: "2026-01-30" };
  delete s.patternLabel;
  assert.equal(hint(me), undefined);
});

test("an unlinked increase must match a unique open charge with a steady prior price", () => {
  const me = book(),
    s = schedule({ start: "2025-10-31" });
  me.schedules.push(s);
  const before = structuredClone(me);
  const h = hint(me);
  assert.equal(h.type, "price");
  assert.equal(h.due, "2026-01-31");
  assert.equal(h.increase, 200);
  assert.deepEqual(me, before);
  for (const edit of [
    (m) => m.schedules.push({ ...s, id: 2 }),
    (m) => m.schedules[0].skipped.push(h.due),
    (m) => (m.schedules[0].start = "2025-10-19"),
    (m) => (m.schedules[0].amount = 910),
    (m) => (m.schedules[0].frequency = "weekly"),
    (m) => (m.schedules[0].paused = true),
    (m) => (m.entries[1].amount = 898),
  ]) {
    const copy = structuredClone(me);
    edit(copy);
    assert.equal(hint(copy), undefined, String(edit));
  }
  const trip = group("Trip", ["Me", "Guest"]);
  trip.me = 1;
  trip.entries = [
    {
      ...h.latest,
      amount: 3000,
      participants: [0, 1],
      occurrence: { id: 1, due: h.due },
    },
  ];
  assert.deepEqual(detectRecurring([me, trip], today), []);
  recordCharge([me], s, h.due, { ...h.latest, existing: h.latest }, today);
  s.amount = h.latest.amount;
  assert.equal(hint(me), undefined);
  assert.equal(me.entries.length, 3);
  assert.equal(monthly([me], "2026-01").spent, 1199);
  assert.deepEqual(load([me]), [me]);
});

test("only the newest linked renewal can warn about a higher charge", () => {
  const me = book();
  me.schedules.push(schedule({ label: "Cinema", start: "2025-10-31" }));
  for (const e of me.entries) e.occurrence = { id: 1, due: e.date };
  me.entries.reverse();
  assert.equal(hint(me).increase, 200);
  assert.equal(hint(me).due, undefined);
  me.entries[0].amount = 900;
  me.entries[1].amount = 1499;
  assert.equal(hint(me), undefined);
  me.entries[0].amount = 1599;
  me.schedules[0].paused = true;
  assert.equal(hint(me), undefined);
});

test("saved anchor survives the short first month and old journals migrate without invented data", () => {
  const me = book(),
    h = hint(me);
  const s = schedule({
    start: h.start,
    billingDay: h.billingDay,
    patternLabel: h.latest.label,
  });
  assert.deepEqual(load([me], 6), [me]);
  me.entries[2].hiddenHint = "repeat";
  me.schedules.push(s);
  const saved = load([me]);
  assert.deepEqual(saved, [me]);
  assert.deepEqual(
    scheduleReport(saved, "2026-02", today).items.map((i) => i.due),
    ["2026-02-28"],
  );
  assert.equal(dueAt(saved[0].schedules[0], 1), "2026-03-31");
  assert.throws(() => load([me], 6));
  for (const props of [
    { billingDay: 28 },
    { billingDay: 30.5 },
    { billingDay: 32 },
    { frequency: "weekly" },
    { start: "2026-02-20" },
    { patternLabel: 1 },
  ])
    assert.throws(() =>
      validateSchedule({ ...s, ...props }, new Set(["Leisure"])),
    );
  me.entries[2].hiddenHint = "bad";
  assert.throws(() => load([me]));
});

test("stopping tracking hides the same evidence while a new purchase can prompt again", () => {
  const me = book();
  const s = schedule({
    start: "2026-02-28",
    billingDay: 31,
    patternLabel: "Movie club",
    label: "Plan",
  });
  me.schedules.push(s);
  const old = monthly([me], "2026-01").spent;
  stopTracking([me], s, today);
  assert.equal(hint(me).latest.hiddenHint, "repeat");
  assert.deepEqual(load([me]), [me]);
  assert.equal(monthly([me], "2026-01").spent, old);
  me.entries.push(book("Movie club", ["2026-02-28"], [1199]).entries[0]);
  assert.equal(hint(me, "2026-03-01").latest.hiddenHint, undefined);
});
test("an unknown weekly purchase needs extra evidence and a transit pass differs from single fares", () => {
  const days = ["2026-01-07", "2026-01-14", "2026-01-21"];
  assert.equal(hint(book("Studio North", days)), undefined);
  assert.equal(
    hint(book("Studio North", [...days, "2026-01-28"], [500, 500, 500, 500]))
      .frequency,
    "weekly",
  );
  assert.equal(hint(book("Monthly metro pass")).kind, "subscription");
  assert.equal(hint(book("Metro fare")), undefined);
});
