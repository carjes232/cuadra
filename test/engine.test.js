import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocation,
  cents,
  group,
  possibleRepeat,
  settle,
  walletLabels,
} from "../web/engine.js";
import { demo, replay, reviewDraft } from "../web/replay.js";
test("strict money and invalid groups", () => {
  assert.equal(cents("1.2"), 120);
  for (const s of [".35", " $.35 ", "00.35", "$0.35"])
    assert.equal(cents(s), 35);
  assert.equal(cents("99999999.99"), 9999999999);
  for (const s of [
    "",
    "0",
    "-1",
    "1.234",
    "1e3",
    "Infinity",
    "100000000",
    "1,2",
    "12 50",
  ])
    assert.throws(() => cents(s));
  assert.throws(() => group("Dinner", ["A", " a"]));
  assert.throws(() => group("Dinner", ["Team A", "team  A"]));
  assert.throws(() => group("Dinner", ["é", "e\u0301"]));
  for (const participants of [[], [1, 1], [4]])
    assert.throws(() => allocation(3, { amount: 10, payer: 0, participants }));
});
test("stable remainder by member order, refunds reverse the split", () => {
  const row = { amount: 101, payer: 1, participants: [2, 0] };
  assert.deepEqual(allocation(3, row), [51, 0, 50]);
  assert.deepEqual(allocation(3, { ...row, amount: -101 }), [-51, 0, -50]);
});
test("manual repeats compare signed cents, payer, normalized text and the people in the split", () => {
  const row = {
    label: "Café ride",
    amount: 280,
    payer: 0,
    participants: [0, 1],
  };
  const entries = [row];
  assert.ok(
    possibleRepeat(
      { ...row, label: " CAFE\u0301    Ride ", participants: [1, 0] },
      entries,
    ),
  );
  assert.ok(!possibleRepeat(row, entries, 0));
  assert.ok(possibleRepeat(row, [row, { ...row }], 0));
  for (const changes of [
    { label: "Dinner" },
    { amount: 281 },
    { amount: -280 },
    { payer: 1 },
    { participants: [0] },
    { participants: [0, 2] },
  ])
    assert.ok(!possibleRepeat({ ...row, ...changes }, entries));
  assert.throws(() => allocation(2, { ...row, payer: null }));
  assert.throws(() => cents("−4.00"), /Refund/);
});
test("manual repeats still ask about a fare when one date is missing", () => {
  const fare = {
    label: "Metro top-up",
    amount: 480,
    currency: "USD",
    payer: 0,
    participants: [0, 1],
  };
  const saved = { ...fare, date: "2026-11-03" };
  assert.ok(possibleRepeat({ ...fare, date: "2026-11-04" }, [fare]));
  assert.ok(possibleRepeat(fare, [saved]));
  assert.ok(!possibleRepeat({ ...fare, date: "2026-11-04" }, [saved]));
  assert.ok(possibleRepeat({ ...fare, date: "2026-11-03" }, [saved]));
});
test("a one-cent bill reverses after a full refund", () => {
  const g = group("Metro", ["A", "B", "C"]);
  g.wallets = walletLabels(g.people, ["A wallet", "B wallet", "C wallet"]);
  const purchase = { amount: 1, payer: 2, participants: [2, 0, 1] };
  assert.deepEqual(allocation(3, purchase), [1, 0, 0]);
  g.entries = [purchase];
  const paid = settle(g);
  assert.equal(paid.total, 1);
  assert.deepEqual(paid.transfers, [
    { from: "Wallet · A wallet", to: "Wallet · C wallet", amount: 1 },
  ]);
  g.entries = [purchase, { ...purchase, amount: -1 }];
  const refunded = settle(g);
  assert.equal(refunded.total, 0);
  assert.deepEqual(
    refunded.rows.map((r) => r.net),
    [0, 0, 0],
  );
  assert.deepEqual(refunded.transfers, []);
});
test("overlap follows the current queue and ledger in either posting order", () => {
  const queue = replay();
  const [, a, b, later] = queue;
  assert.match(reviewDraft(b, [], queue).reason, /A2 · pending/);
  for (const [first, second] of [
    [a, b],
    [b, a],
  ]) {
    const pending = queue.filter((row) => row !== first);
    const posted = [
      { ...first, label: "Edited ride", payer: 2, participants: [1, 2] },
    ];
    const warning = reviewDraft(second, posted, pending);
    assert.ok(warning.needsCheck);
    assert.match(
      warning.reason,
      new RegExp("duplicate of " + first.id + " · already posted"),
    );
    const alone = reviewDraft(second, [], pending);
    assert.ok(!alone.needsCheck);
    assert.doesNotMatch(alone.reason, /duplicate|pending/);
    assert.ok(!reviewDraft(later, posted, pending).needsCheck);
  }
  assert.deepEqual(queue, replay());
});
test("shared wallets net after per-person allocation", () => {
  const g = demo();
  g.wallets = walletLabels(g.people, ["Team One", " team  ONE ", "", ""]);
  assert.throws(() =>
    walletLabels(["wallet · team one", "2"], ["", "Team One"]),
  );
  assert.deepEqual(settle(g).transfers, [
    { from: "Person 4", to: "Wallet · Team One", amount: 1022 },
    { from: "Person 4", to: "Person 3", amount: 689 },
  ]);
});
test("overlap replay and reviewed settlement", () => {
  const g = demo(),
    queue = replay();
  assert.deepEqual(queue, replay());
  assert.ok(queue.every((row) => !queue.some((other) => other.id === row.ref)));
  assert.match(queue[2].reason, /duplicate of A2/);
  assert.match(queue[3].reason, /second ride/);
  assert.match(queue[4].reason, /fee/);
  assert.equal(queue[5].amount, -400);
  assert.match(queue[6].reason, /Unclear/);
  g.entries.push(...queue.filter((e) => !["B1", "B5"].includes(e.id)));
  const result = settle(g);
  assert.equal(result.total, 11890);
  assert.deepEqual(
    result.rows.map((r) => r.net),
    [-1829, 3572, 328, -2071],
  );
  const net = new Map(result.rows.map((r) => [r.name, r.net]));
  for (const t of result.transfers) {
    net.set(t.from, net.get(t.from) + t.amount);
    net.set(t.to, net.get(t.to) - t.amount);
  }
  assert.deepEqual([...net.values()], [0, 0, 0, 0]);
});
test("refund drafts use the current purchase without mutating earlier decisions", () => {
  const queue = replay();
  const purchase = { ...queue[0], payer: 1, participants: [0, 1] };
  const refund = queue[5];
  assert.equal(reviewDraft(refund, []).needsCheck, true);
  assert.equal(
    reviewDraft(refund, [{ ...purchase, amount: -100 }]).needsCheck,
    true,
  );
  const draft = reviewDraft(refund, [purchase]);
  assert.equal(draft.payer, 1);
  assert.deepEqual(draft.participants, [0, 1]);
  assert.deepEqual(
    settle({ ...demo(), entries: [purchase, draft] }).rows.map((r) => r.net),
    [-425, 425, 0, 0],
  );
  purchase.participants.pop();
  assert.deepEqual(draft.participants, [0, 1]);
  assert.deepEqual(queue, replay());
});
test("separate partial refunds round independently", () => {
  const g = group("Dinner", ["1", "2", "3"]);
  g.entries = [10, -5, -5].map((amount) => ({
    amount,
    payer: 0,
    participants: [0, 1, 2],
  }));
  const result = settle(g);
  assert.equal(result.total, 0);
  assert.deepEqual(
    result.rows.map((r) => r.net),
    [0, 1, -1],
  );
});
