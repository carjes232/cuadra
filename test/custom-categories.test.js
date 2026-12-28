import test from "node:test";
import assert from "node:assert/strict";
import {
  categoryName,
  categoryList,
  changeCategory,
  entriesUsing,
  keepCategory,
  readCategory,
} from "../web/category-list.js";
import { suggestCategory } from "../web/categories.js";
import { personalBook, monthly, restore } from "../web/journal.js";
import { settle, group } from "../web/engine.js";
import { example } from "../web/inbox-example.js";
import { parseImport, reviewedEntry } from "../web/imports.js";

const load = (books, version = 5) =>
  restore(JSON.stringify({ version, books }));
const date = "2025-03-02";
const item = {
  label: "Club",
  currency: "USD",
  category: "Pets",
  date,
  payer: 0,
  amount: 2400,
  participants: [0],
  income: false,
};

test("custom names are normalized, unique and separate from built-in and reserved labels", () => {
  const me = personalBook();
  const selection = readCategory(me, "", "  Cafe\u0301  &  tea ");
  assert.equal(selection, "Café & tea");
  assert.deepEqual(me.customCategories, []);
  keepCategory(me, selection);
  keepCategory(me, selection);
  assert.deepEqual(me.customCategories, [selection]);
  assert.equal(readCategory(me, selection), selection);
  assert.throws(() => readCategory(me, "Other name"));
  for (const value of [
    null,
    "",
    "   ",
    "x".repeat(33),
    "a\nb",
    "a\u202eb",
    "a\u200bb",
    "HOME",
    "other",
    " unCategorized ",
    "income",
    "refund",
    "CAFE\u0301  &  tea",
  ])
    assert.throws(() => categoryName(value, me.customCategories));
  assert.ok(
    categoryList(personalBook()).every((n) => categoryList(me).includes(n)),
  );
});

test("rename and reassignment update all months, unlinked groups and previous choices atomically", () => {
  const me = personalBook();
  me.customCategories.push("Pets", "Care");
  me.entries.push({ ...item }, { ...item, date: "2025-02-01", amount: -800 });
  const g = group("Walks", ["A", "B"]);
  g.me = null;
  g.entries.push({ ...item, participants: [0, 1] });
  const books = [me, g];
  const before = structuredClone(books);
  for (const [from, to, remove] of [
    ["Pets", "Care", false],
    ["Pets", "pets", true],
    ["Pets", "Unknown", true],
    ["Pets", "Pets", true],
    ["Food", "Pets", true],
  ]) {
    assert.throws(() => changeCategory(books, from, to, remove));
    assert.deepEqual(books, before);
  }
  changeCategory(books, "Pets", "Dog walks");
  assert.equal(entriesUsing(books, "Dog walks").length, 3);
  assert.deepEqual(suggestCategory("Club", [], g.entries), {
    category: "Dog walks",
    reason: "Your previous choice",
  });
  assert.equal(monthly(books, "2025-02").categories.get("Dog walks"), -800);
  assert.equal(monthly(books, "2025-03").spent, 2400);
  changeCategory(books, "Dog walks", "Care", true);
  assert.deepEqual(load(books), books);
  assert.deepEqual(me.customCategories, ["Care"]);
  assert.deepEqual(settle(g), settle(before[1]));
  g.me = 1;
  assert.equal(monthly(books, "2025-03").categories.get("Care"), 3600);
  changeCategory(books, "Care", "Other", true);
  assert.equal(entriesUsing(books, "Other").length, 3);
  assert.equal(suggestCategory("Club", [], g.entries), null);
  assert.deepEqual(me.customCategories, []);
});

test("reviewed labels can create receipt categories but an imported document cannot", () => {
  const me = personalBook();
  const [receipt] = parseImport(JSON.stringify(example));
  const fields = {
    date: receipt.date,
    currency: receipt.currency,
    label: receipt.label,
    amount: "54",
    payer: 0,
    participants: [0],
    type: "expense",
    category: "",
    newCategory: "  Team meals ",
    items: receipt.items.map((row) => ({
      label: row.label,
      amount: (row.amount / 100).toFixed(2),
      participants: [0],
    })),
  };
  const preview = reviewedEntry(receipt, fields, me, me);
  assert.equal(preview.category, "Team meals");
  assert.deepEqual(me.customCategories, []);
  assert.throws(() =>
    reviewedEntry(receipt, { ...fields, category: "Unknown" }, me, me),
  );
  keepCategory(me, preview.category);
  me.entries.push(preview);
  changeCategory([me], "Team meals", "Meals together");
  assert.deepEqual(load([me]), [me]);
  for (const key of ["category", "newCategory", "repayments"]) {
    const data = structuredClone(example);
    data.documents[0][key] = "Unreviewed";
    assert.throws(() => parseImport(JSON.stringify(data)));
  }
});

test("storage rejects invalid, unregistered and legacy custom categories", () => {
  const me = personalBook();
  me.entries.push({ ...item });
  for (const invalid of [
    ["Other"],
    ["Pets", "pets"],
    [" Pets "],
    ["Food"],
    [],
    "Pets",
    [null],
    ["Different"],
  ]) {
    me.customCategories = invalid;
    assert.throws(() => load([me]));
  }
  me.customCategories = ["Pets"];
  assert.throws(() => load([me], 4));
  assert.deepEqual(load([me]), [me]);
  delete me.customCategories;
  me.entries = [];
  assert.throws(() => load([me]));
});
