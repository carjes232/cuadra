import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { allocation, group, settle } from "../web/engine.js";
import { monthly, personalBook, restore } from "../web/journal.js";
import { example } from "../web/inbox-example.js";
import { canRead, extract, promptText } from "../web/capture.js";
import {
  findPosted,
  holds,
  parseImport,
  previewImport,
  related,
  resolveReview,
  reviewedEntry,
  reviewPlan,
  sameSource,
  sourceOf,
} from "../web/imports.js";

const text = JSON.stringify(example);
const queue = parseImport(text);
const [receipt, charge, pending, credit, unclear] = queue;
const dinner = () => ({
  ...group("Dinner", ["Me", "Guest 1", "Guest 2"]),
  me: 0,
});
const fields = (d, changes = {}) => ({
  label: d.label,
  date: d.date,
  currency: d.currency,
  category: "Food",
  type: "expense",
  payer: 0,
  amount: (Math.abs(d.amount) / 100).toFixed(2),
  participants: [0],
  items: d.items?.map((r, i) => ({
    label: r.label,
    amount: (r.amount / 100).toFixed(2),
    participants: i === 1 ? [0] : [0, 1, 2],
  })),
  ...changes,
});

test("the copyable instructions and setup guide include valid samples", () => {
  const guide = readFileSync("INBOX.md", "utf8");
  const metro = previewImport(guide.split("```json")[1].split("```")[0]);
  assert.deepEqual(metro, [
    {
      id: "A · 1",
      amountMinor: 280,
      currency: "USD",
      holds: [],
      possibleMatches: [],
    },
  ]);
  assert.equal(parseImport(promptText.split("\n")[1])[0].amount, 1200);
  assert.deepEqual(parseImport("```json\n" + text + "\n```"), queue);
  const summary = previewImport(text);
  assert.deepEqual(summary[0].possibleMatches, ["D · 1", "D · 2"]);
  assert.deepEqual(summary[2].holds, ["Pending authorization"]);
  assert.deepEqual(summary[3].holds, ["Classify credit"]);
  assert.deepEqual(summary[4].holds, [
    "Check date",
    "Check currency",
    "Total mismatch",
  ]);
  assert.doesNotMatch(JSON.stringify(summary), /KIOSK|T07|Incoming/);
});

test("one bad row rejects the whole response including unsupported actions, signs, dates and currency types", () => {
  for (const change of [
    (obj) => (obj.version = 0),
    (obj) => (obj.approved = true),
    (obj) => (obj.documents[2].payer = 1),
    (obj) => (obj.documents[0].rows[0].participants = [1]),
    (obj) => (obj.documents[2].date = "2026-02-29"),
    (obj) => (obj.documents[2].currency = 123),
    (obj) => (obj.documents[2].id = "D"),
    (obj) => (obj.documents[1].rows[0].time = "25:00"),
    (obj) => (obj.documents[1].rows[0].status = "item"),
    (obj) => (obj.documents[0].rows[2].cents = 400),
    (obj) => (obj.documents[1].rows[2].cents = 1400),
    (obj) => (obj.documents[1].rows[1].cents = -5400),
    (obj) => (obj.documents[1].rows[1].cents = 5400.5),
    (obj) => (obj.documents[1].rows[1].amountText = "50.00"),
    (obj) => (obj.documents[1].rows[0].label = "x\u202ey"),
    (obj) => obj.documents[0].rows.pop(),
    (obj) =>
      (obj.documents[1].rows = Array(100).fill(obj.documents[1].rows[0])),
    (obj) =>
      (obj.documents[0].rows = Array(51)
        .fill(obj.documents[0].rows[0])
        .concat(obj.documents[0].rows.at(-1))),
    (obj) => (obj.documents = Array(11).fill(obj.documents[1])),
  ]) {
    const copy = structuredClone(example);
    change(copy);
    assert.throws(() => parseImport(JSON.stringify(copy)), String(change));
  }
  assert.throws(() => parseImport(text, " "), /nickname/);
  assert.throws(() => parseImport("é".repeat(33000)), /64 KB/);
  assert.throws(() => parseImport("prose\n" + text), /Paste only/);
});

test("ambiguous details and contradictory evidence never prefill a date or bypass reconciliation", () => {
  const copy = structuredClone(example);
  copy.documents[2].date = "2026-06-07";
  copy.documents[0].date = "2026-07-06";
  const drafts = parseImport(JSON.stringify(copy));
  assert.equal(drafts[4].date, null);
  assert.equal(drafts[0].date, null);
  const book = dinner();
  const corrected = { date: "2026-06-07", currency: "USD" };
  const check = (source, changes) =>
    reviewedEntry(source, fields(source, changes), book);
  assert.throws(() => check(unclear, {}), /currency/);
  assert.throws(() => check(unclear, { currency: "USD" }), /date/);
  assert.throws(() => check(unclear, corrected), /1\.00/);
  assert.equal(check(unclear, { ...corrected, amount: "9.50" }).amount, 950);
  assert.throws(() => check({ ...charge, currency: "CAD" }, corrected), /USD/);
  assert.throws(() => check(receipt, { payer: null }), /who paid/);
  assert.throws(() => check(receipt, { items: [] }), /differ/);
});

test("pending and unknown charges, credit direction and account type require explicit decisions", () => {
  const book = personalBook();
  const make = (d, overrides) =>
    reviewedEntry(d, fields(d, overrides), book, book);
  assert.throws(() => make(pending, { posted: true }), /Pending/);
  const unknown = { ...charge, status: "unknown" };
  assert.throws(() => make(unknown), /posted/);
  assert.equal(make(unknown, { posted: true }).amount, 5400);
  assert.throws(() => make(credit), /direction/);
  assert.throws(() => make(charge, { type: "refund" }), /direction/);
  assert.equal(make(credit, { type: "refund" }).amount, -1400);
  assert.throws(
    () =>
      reviewedEntry(credit, fields(credit, { type: "income" }), dinner(), book),
    /Choose/,
  );
  book.entries.push(make(credit, { type: "income" }));
  assert.equal(monthly([book], "2026-06").income, 1400);
  assert.ok(findPosted({ ...credit, ref: null }, [book]).length);
});

test("linking is a deliberate receipt decision in either input order and survives a v2 save", () => {
  for (const order of [queue, queue.toReversed()]) {
    const book = dinner();
    const books = [personalBook(), book];
    const plan = (source, overrides) =>
      reviewPlan(source, fields(source, overrides), book, books, order);
    assert.deepEqual(plan(receipt).links, [charge]);
    assert.deepEqual(plan(receipt, { label: "Dinner" }).links, [charge]);
    assert.deepEqual(plan(receipt, { date: "2026-06-08" }).links, []);
    assert.deepEqual(plan(charge).links, []);
    assert.throws(() => resolveReview(plan(charge), "link-0"), /Decide/);
    assert.throws(() => resolveReview(plan(receipt), ""), /Decide/);
    assert.equal(
      resolveReview(plan(receipt), "separate").entry.origins.length,
      1,
    );
    const { entry, link } = resolveReview(plan(receipt), "link-0");
    assert.equal(link, charge);
    assert.equal(book.entries.length, 0);
    book.entries.push(entry);
    assert.deepEqual(allocation(3, entry), [2600, 1400, 1400]);
    assert.deepEqual(settle(book).transfers, [
      { from: "Guest 1", to: "Me", amount: 1400 },
      { from: "Guest 2", to: "Me", amount: 1400 },
    ]);
    const loaded = restore(JSON.stringify({ version: 2, books }));
    const month = monthly(loaded, "2026-06");
    assert.equal(month.spent, 2600);
    assert.equal(month.paid, 5400);
    assert.equal(month.categories.get("Food"), 2600);
    assert.equal(month.activity.length, 1);
    assert.throws(
      () => plan(receipt, { label: "Changed" }),
      /already recorded/,
    );
    assert.throws(
      () => reviewPlan(charge, fields(charge), loaded[0], loaded, []),
      /already recorded/,
    );
    assert.throws(
      () => restore(JSON.stringify({ version: 1, books })),
      /Invalid/,
    );
    loaded[1].entries[0].items[0].amount++;
    assert.throws(
      () => restore(JSON.stringify({ version: 2, books: loaded })),
      /total/,
    );
  }
});

test("a repeated fare is reviewable, an exact scoped reference cannot post twice", () => {
  const a = { ...charge, label: "Metro", ref: "M1", amount: 280 };
  const b = { ...a, ref: "M2", time: "17:00" };
  const again = { ...a, id: "Other", label: "Different spelling" };
  assert.equal(related(a, [a, b, again]).length, 2);
  const empty = personalBook();
  assert.ok(reviewPlan(a, fields(a), empty, [empty], [a, again]).copiesOnly);
  const book = personalBook();
  const plan = (d) => reviewPlan(d, fields(d), book, [book], []);
  book.entries.push(plan(a).entry);
  assert.throws(() => plan(again), /already/);
  assert.throws(() => resolveReview(plan(b)), /Decide/);
  assert.equal(resolveReview(plan(b), "separate").entry.amount, 280);
  assert.equal(plan({ ...a, scope: "Other card" }).posted[0].exact, false);
  const key = sourceOf(receipt);
  assert.ok(!sameSource(key, { ...key, date: "2026-06-08" }));
  assert.ok(!sameSource(key, { ...key, merchant: "Kiosk" }));
  assert.ok(!sameSource(key, { ...key, ref: null }));
});

test("itemized signed cents conserve the receipt total across payer, subsets, and wallets", () => {
  const book = dinner();
  book.wallets = ["", "House", "House"];
  for (let payer = 0; payer < 3; payer++) {
    for (let mask = 1; mask < 8; mask++) {
      const people = [0, 1, 2].filter((i) => mask & (1 << i));
      const f = fields(receipt, { payer });
      f.items[1].participants = people;
      f.items[2].participants = people;
      const entry = reviewedEntry(receipt, f, book);
      const shares = allocation(3, entry);
      assert.equal(
        shares.reduce((a, b) => a + b),
        5400,
      );
      assert.equal(
        settle({ ...book, entries: [entry] }).rows.reduce(
          (n, row) => n + row.net,
          0,
        ),
        0,
      );
      assert.throws(
        () => allocation(3, { ...entry, participants: [0] }),
        /people/,
      );
      entry.items[2].participants = [];
      assert.throws(() => allocation(3, entry), /participants/);
    }
  }
});

test("a missing, unavailable, downloadable or interrupted model never starts a session", async () => {
  const file = new File(["fictional"], "example.png", { type: "image/png" });
  const controller = new AbortController();
  let attempts = 0;
  const model = {
    create() {
      attempts++;
    },
  };
  assert.equal(await canRead(null), false);
  for (const value of ["unavailable", "downloadable", "downloading"]) {
    model.availability = async () => value;
    assert.equal(await canRead(model), false);
    await assert.rejects(extract(file, controller.signal, model), /No ready/);
  }
  model.availability = async () => "available";
  await assert.rejects(
    extract(
      { size: 9 * 1024 * 1024, type: "image/png" },
      controller.signal,
      model,
    ),
    /8 MB/,
  );
  controller.abort();
  await assert.rejects(extract(file, controller.signal, model), /abort/i);
  assert.equal(attempts, 0);
});

test("printed separators need two decimal digits and matching signed cents", () => {
  function read(amountText, cents) {
    const card = structuredClone(example.documents[1]);
    card.rows = [{ ...card.rows[0], amountText, cents }];
    return parseImport(JSON.stringify({ version: 1, documents: [card] }))[0];
  }
  for (const [printed, n] of [
    ["$1,120.00", 112000],
    ["1.120,00 debit", 112000],
    ["3,25", 325],
    ["−$3,25", -325],
    ["1,234,567.89 credit", -123456789],
  ]) {
    const row = read(printed, n);
    assert.equal(row.amount, n);
    assert.equal(row.amountText, printed);
  }
  for (const [printed, n] of [
    ["1,120", 112000],
    ["1.120", 112000],
    ["1,12,000.00", 11200000],
    ["1.20,00", 12000],
    ["1,234.00", 1234],
    ["$1,200.0", 120000],
    ["3,25 debit", -325],
    ["0.00", 0],
  ]) {
    assert.throws(() => read(printed, n), /Document D, row 1/);
  }
});

test("zero receipt items are visible evidence only, with no change to splits or journal format", () => {
  const copy = structuredClone(example);
  const rows = copy.documents[0].rows;
  const zero = {
    ...rows[0],
    label: "Included tax",
    amountText: "$0.00",
    cents: 0,
  };
  rows.splice(1, 0, zero);
  const encode = () => JSON.stringify(copy);
  const [draft] = parseImport(encode());
  assert.equal(draft.zeroItems[0].label, zero.label);
  assert.equal(previewImport(encode())[0].zeroItemCount, 1);
  assert.deepEqual(draft.items, receipt.items);
  const entry = reviewedEntry(draft, fields(draft), dinner());
  assert.deepEqual(allocation(3, entry), [2600, 1400, 1400]);
  assert.doesNotMatch(JSON.stringify(entry), /Included tax|zeroItems/);
  zero.amountText = "0.09";
  assert.throws(() => parseImport(encode()), /Document C, row 2/);
  zero.amountText = "0,00";
  copy.documents[0].rows = [zero, rows.at(-1)];
  assert.throws(() => parseImport(encode()), /nonzero item/);
  copy.documents[0].rows = [rows[0], { ...zero, status: "total" }];
  assert.throws(() => parseImport(encode()), /Document C, row 2/);
});

test("receipt reference corrections recheck both the original and corrected keys", () => {
  const book = dinner();
  const source = { ...receipt, ref: "Q081" };
  const plan = (d, ref) =>
    reviewPlan(d, fields(d, { ref }), book, [personalBook(), book], []);
  const corrected = plan(source, " QO81 ").entry;
  assert.equal(corrected.origins[0].ref, "QO81");
  assert.equal(source.ref, "Q081");
  assert.equal(plan(source, "").entry.origins[0].ref, null);
  assert.throws(() => plan(source, "a".repeat(49)), /reference/);
  book.entries.push(corrected);
  assert.throws(() => plan(source, "QO81"), /already recorded/);
  assert.throws(
    () => plan({ ...source, ref: "QO81" }, "Q081"),
    /already recorded/,
  );
  assert.equal(plan(source, "Q082").posted[0].exact, false);
});
