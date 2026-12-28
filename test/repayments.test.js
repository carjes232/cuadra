import test from "node:test";
import assert from "node:assert/strict";
import { group, settle } from "../web/engine.js";
import { dashboard } from "../web/dashboard.js";
import {
  personalBook,
  repaymentPlan,
  restore,
  budgetKey,
  reportKey,
} from "../web/journal.js";

const date = "2025-03-07";
const month = date.slice(0, 7);
const payment = (amount, from = 1, to = 0) => ({ from, to, amount, date });
function dinner(size = 2) {
  const g = group("Dinner", ["A", "B", "C", "D"].slice(0, size));
  g.me = 1;
  g.entries.push({
    label: "Meal",
    date,
    amount: size * 1000,
    currency: "USD",
    category: "Food",
    income: false,
    payer: 0,
    participants: g.people.map((_, i) => i),
  });
  return g;
}
const save = (books, version = 5) =>
  restore(JSON.stringify({ version, books }));

test("a repayment changes balances only and previews have no side effects", () => {
  const group = dinner(),
    me = personalBook();
  me.budgets[budgetKey(month, "USD")] = 1200;
  const books = [me, group];
  const facts = () => {
    const { spent, income, net, categories, paid, limit, activity } = dashboard(
      books,
      month,
      true,
    );
    return {
      spent,
      income,
      net,
      categories,
      paid,
      limit,
      count: activity.length,
    };
  };
  const before = facts();
  assert.equal(before.spent, 1000);
  const first = repaymentPlan(group, payment(500));
  assert.deepEqual(group.repayments, []);
  assert.equal(first.limit, 1000);
  assert.equal(first.repeat, false);
  assert.deepEqual(first.after.transfers, [
    { from: "B", to: "A", amount: 500 },
  ]);
  group.repayments = first.repayments;
  const last = repaymentPlan(group, payment(500));
  assert.ok(last.repeat);
  group.repayments = last.repayments;
  assert.deepEqual(settle(group).transfers, []);
  assert.equal(settle(group).total, 2000);
  assert.deepEqual(
    settle(group).rows.map((r) => [r.paid, r.share, r.sent, r.received, r.net]),
    [
      [2000, 1000, 0, 1000, 0],
      [0, 1000, 1000, 0, 0],
    ],
  );
  assert.deepEqual(facts(), before);
  assert.deepEqual(save(books), books);
  group.repayments.splice(0, 1);
  assert.deepEqual(settle(group), first.after);
});

test("repayment history follows people across wallet regrouping and reload", () => {
  const g = dinner(4);
  g.wallets = ["Left", "Left", "Right", "Right"];
  const plan = repaymentPlan(g, payment(750, 3, 1));
  g.repayments = plan.repayments;
  assert.deepEqual(settle(g).transfers, [
    { from: "Wallet · Right", to: "Wallet · Left", amount: 1250 },
  ]);
  g.wallets = ["", "Together", "", "Together"];
  assert.throws(() => repaymentPlan(g, payment(200, 3, 1)));
  const [, loaded] = save([personalBook(), g]);
  assert.equal(settle(loaded).rows[1].net, -2000);
  loaded.wallets.fill("");
  assert.deepEqual(
    settle(loaded).rows.map((r) => r.net),
    [3000, -1750, -1000, -250],
  );
  assert.deepEqual(loaded.repayments, [payment(750, 3, 1)]);
});

test("settled travel expenses can change without rewriting a repayment or its currency", () => {
  const g = dinner();
  g.travel = true;
  const exchange = { from: "EUR", to: "USD", rate: "1.25" };
  Object.assign(g.entries[0], { currency: "EUR", amount: 1600, exchange });
  g.repayments = repaymentPlan(g, payment(1000)).repayments;
  assert.deepEqual(settle(g).transfers, []);
  g.entries[0].amount = 960;
  const me = personalBook();
  me.combined = true;
  me.reportRates[reportKey(date, "EUR", "USD")] = { exchange };
  const loaded = save([me, g]);
  assert.deepEqual(loaded, [me, g]);
  assert.deepEqual(settle(loaded[1]).transfers, [
    { from: "A", to: "B", amount: 400 },
  ]);
  assert.equal(dashboard(loaded, month, true).spent, 600);
  loaded[1].entries.pop();
  assert.deepEqual(settle(save(loaded)[1]).transfers, [
    { from: "A", to: "B", amount: 1000 },
  ]);
  assert.equal(dashboard(loaded, month, true).activity.length, 0);
});

test("new payments respect both balances, dates and the settlement currency", () => {
  const g = dinner(4);
  g.entries.push({
    ...g.entries[0],
    amount: 2000,
    payer: 2,
    participants: [1, 2, 3],
  });
  // Allow a different valid pair than the suggested order.
  const plan = repaymentPlan(g, payment(100, 1, 2));
  assert.equal(plan.limit, 333);
  assert.equal(
    plan.after.rows.reduce((sum, r) => sum + r.net, 0),
    0,
  );
  for (const invalid of [
    payment(334, 1, 2),
    payment(1668),
    payment(1, 0, 1),
    payment(1, 1, 1),
    payment(1, 2, 0),
    payment(1, 5, 0),
    payment(0),
    payment(-1),
    payment(0.5),
    { ...payment(1), date: "9999-01-01" },
    { ...payment(1), date: "2025-02-29" },
  ])
    assert.throws(() => repaymentPlan(g, invalid));
  assert.deepEqual(g.repayments, []);
});

test("old journals start empty and invalid payment histories fail as a unit", () => {
  const old = [personalBook(), dinner()];
  delete old[0].customCategories;
  delete old[1].repayments;
  assert.deepEqual(save(old, 4), [personalBook(), dinner()]);
  const books = [personalBook(), dinner()];
  books[1].repayments.push(payment(1000));
  assert.throws(() => save(books, 4));
  const incomplete = structuredClone(books);
  delete incomplete[1].repayments;
  assert.throws(() => save(incomplete));
  for (const invalid of [
    payment(1, 0, 0),
    payment(1, -1),
    payment(1, 1, "0"),
    payment(1, 1, 9),
    payment(0),
    payment(1.2),
    payment(-5),
    payment(10000000000),
    { ...payment(1), date: "bad" },
  ]) {
    const copy = structuredClone(books);
    copy[1].repayments.push(invalid);
    assert.throws(() => save(copy));
  }
  assert.throws(() =>
    save([{ ...personalBook(), repayments: [payment(1000)] }]),
  );
});
