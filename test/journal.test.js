import test from "node:test";
import assert from "node:assert/strict";
import { group, possibleRepeat, settle } from "../web/engine.js";
import {
  personalBook,
  monthly,
  restore,
  localDate,
  storageKey,
  validDate,
} from "../web/journal.js";
import { journalStore } from "../web/storage.js";

function books() {
  const me = personalBook();
  const trip = group("Weekend", ["Person 1", "Person 2", "Person 3"]);
  trip.me = 0;
  const row = {
    label: "Dinner",
    payer: 0,
    category: "Food",
    date: "2026-04-30",
    amount: 9000,
    currency: "USD",
    participants: [0, 1, 2],
    income: false,
  };
  trip.entries.push(row);
  me.entries.push(
    { ...row, participants: [0], label: "Lunch", amount: 1200 },
    {
      ...row,
      participants: [0],
      label: "Income",
      category: "Other",
      income: true,
      amount: 25000,
    },
    {
      ...row,
      participants: [0],
      label: "May",
      date: "2026-05-01",
      amount: 100,
    },
  );
  return [me, trip];
}
test("count the share exactly once, separately from cash paid, income and the next month", () => {
  const journal = books();
  const april = monthly(journal, "2026-04");
  assert.deepEqual(
    [april.spent, april.paid, april.income, april.activity.length],
    [4200, 10200, 25000, 3],
  );
  assert.equal(april.categories.get("Food"), 4200);
  assert.equal(monthly(journal, "2026-05").spent, 100);
  journal[1].wallets = ["Shared", "Shared", ""];
  assert.equal(monthly(journal, "2026-04").spent, 4200);
  assert.equal(settle(journal[1]).transfers[0].amount, 3000);
  journal[1].me = 1;
  const second = monthly(journal, "2026-04");
  assert.deepEqual([second.spent, second.paid], [4200, 1200]);
  journal[1].me = null;
  assert.equal(monthly(journal, "2026-04").spent, 1200);
});
test("refund shares, excluded people and cent remainders agree with the group", () => {
  const journal = books(),
    trip = journal[1],
    row = trip.entries[0];
  trip.entries.push(
    { ...row, amount: -101, payer: 1 },
    { ...row, amount: 300, participants: [1, 2] },
  );
  const result = monthly(journal, "2026-04");
  assert.deepEqual([result.spent, result.paid], [4166, 10500]);
  assert.equal(result.spent - 1200, settle(trip).rows[0].share);
  assert.ok(!possibleRepeat({ ...row, income: true }, [row]));
  assert.ok(!possibleRepeat({ ...row, date: "2026-05-01" }, [row]));
  assert.ok(possibleRepeat(row, [row]));
});
test("journal dates follow the local calendar and invalid dates cannot be restored", () => {
  assert.equal(localDate(new Date(2026, 2, 4, 23, 59)), "2026-03-04");
  assert.ok(validDate("2024-02-29"));
  for (const d of ["2026-02-29", "2026-13-01", "2026-02", "x", undefined])
    assert.ok(!validDate(d));
});
test("restore whitelists fields and validates an entire snapshot before use", () => {
  const encode = (journal) => JSON.stringify({ version: 1, books: journal });
  const example = books();
  example[1].entries[0].id = "B4";
  example[0].image = "unexpected";
  assert.deepEqual(restore(encode(example)), books());
  for (const mutate of [
    (b) => (b[1].me = 7),
    (b) => (b[1].entries[0].amount = 1.5),
    (b) => (b[1].entries[0].income = true),
    (b) => (b[0].entries[0].category = "<b>"),
    (b) => (b[0].entries[0].date = "2026-02-31"),
    (b) => (b[1].entries[0].participants = [1, 1]),
    (b) => (b[0].entries[0].payer = 2),
    (b) => (b[0].wallets = []),
    (b) => (b[1].entries[0].label = " "),
    (b) => (b[0].budgets["2026-13"] = 1),
    (b) => (b[0].budgets["2026-10"] = -1),
  ]) {
    const sample = books();
    mutate(sample);
    assert.throws(() => restore(encode(sample)));
  }
  for (const bad of [
    "{",
    "null",
    '{"version":2,"books":[]}',
    '{"version":1,"books":[]}',
  ])
    assert.throws(() => restore(bad));
});
test("explicit save, restore, delete, stale tab and unavailable storage", () => {
  const db = new Map([["other", "untouched"]]);
  const storage = () => ({
    getItem: (k) => db.get(k) ?? null,
    setItem: (k, v) => db.set(k, v),
    removeItem: (k) => db.delete(k),
  });
  const store = journalStore(storage);
  store.books = books();
  assert.equal(db.size, 1);
  store.save();
  const restored = journalStore(storage);
  assert.ok(restored.enabled);
  assert.deepEqual(restored.books, store.books);
  store.clear();
  restored.save();
  assert.equal(restored.enabled, false);
  assert.deepEqual([...db], [["other", "untouched"]]);
  db.set(storageKey, "{");
  const fallback = journalStore(storage);
  assert.ok(!fallback.enabled && fallback.message);
  assert.equal(db.get(storageKey), "{");
  fallback.clear();
  const blocked = journalStore(() => {
    throw Error("denied");
  });
  blocked.save();
  assert.ok(!blocked.enabled && blocked.message);
});
