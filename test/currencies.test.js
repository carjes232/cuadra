import assert from "node:assert/strict";
import test from "node:test";
import { cents, group, possibleRepeat, settle } from "../web/engine.js";
import { currencies, money } from "../web/money.js";
import {
  personalBook,
  monthly,
  budgetKey,
  restore,
  storageKey,
} from "../web/journal.js";
import { journalStore } from "../web/storage.js";
import {
  holds,
  parseImport,
  reviewPlan,
  findPosted,
  reviewedEntry,
} from "../web/imports.js";
import { parseReceipt } from "../web/receipt.js";

const printed =
  "CAFÉ AZUL\nFactura Nº A401\n24/05/2026 13:37\nMenú 16,40 €\nTé frío 6,00 €\nDescuento -1,00 €\nSubtotal 21,40 €\nIVA 10% 2,14 €\nTOTAL A PAGAR 23,54 €\nEfectivo 25,00\nCambio 1,46";
const fields = (source, currency, participants = [0]) => ({
  currency,
  date: "2026-05-24",
  category: "Food",
  type: "expense",
  amount: "23,54",
  label: source.label,
  payer: 0,
  participants,
  items: source.items.map((i) => ({
    label: i.label,
    amount: (i.amount / 100).toFixed(2),
    participants,
  })),
});

test("Spanish VAT, signed discount, day-first date and tender yield one reconciled receipt", () => {
  const r = parseReceipt(printed);
  assert.equal(r.currency, "EUR");
  assert.equal(r.date, "2026-05-24");
  assert.equal(r.ref, "A401");
  assert.equal(r.label, "CAFÉ AZUL");
  assert.equal(r.amount, 2354);
  assert.deepEqual(
    r.items.map((i) => i.amount),
    [1640, 600, -100, 214],
  );
  assert.deepEqual(holds(r), []);
  const included = parseReceipt(
    "TIENDA\nUSD\n03/04/2026\nTé 12,50\nIVA incluido 1,20\nPropina sugerida 1,25\nImporte total 12,50",
  );
  assert.equal(included.date, null);
  assert.deepEqual(
    included.items.map((i) => i.amount),
    [1250],
  );
  assert.throws(
    () => parseReceipt("Estado de cuenta\nTé 1,00\nTotal 1,00"),
    /card activity/,
  );
  assert.throws(() => parseReceipt(printed, "Card", "MXN"), /EUR/);
  assert.throws(() => parseReceipt(printed + "\nUSD"), /multiple currencies/);
});

test("whole pesos need explicit COP, and language never chooses a currency", () => {
  const text =
    "MERCADO\nTicket C222\n21/09/2026\nCafé $12.500\nPan $2.000\nDescuento -$1.000\nTotal $13.500";
  assert.throws(() => parseReceipt(text), /select COP/);
  for (const r of [
    parseReceipt("COP\n" + text),
    parseReceipt(text, "Card", "COP"),
  ]) {
    assert.equal(r.amount, 1350000);
    assert.equal(r.currency, "COP");
    assert.equal(r.label, "MERCADO");
    assert.deepEqual(
      r.items.map((i) => i.amount),
      [1250000, 200000, -100000],
    );
  }
  assert.equal(parseReceipt(text, "Card", "COP").chosenCurrency, true);
  assert.equal(parseReceipt("Pesos colombianos\n" + text).amount, 1350000);
  assert.equal(
    parseReceipt("TIENDA\nPesos mexicanos\nPan $3.20\nTotal $3.20").currency,
    "MXN",
  );
  const ambiguous = parseReceipt(
    "TIENDA\nRecibo 145\n04/07/2026\nPan $1,25\nTotal $1,25",
  );
  assert.deepEqual(holds(ambiguous), ["Check date", "Check currency"]);
  assert.equal(parseReceipt("SHOP\nPen 1.25\nTOTAL 1.25").currency, null);
  assert.equal(
    parseReceipt("BAZAR\nPEN\n2026-11-27\nPan S/ 4.90\nTotal S/ 4.90").currency,
    "PEN",
  );
  assert.deepEqual(
    holds(parseReceipt("TIENDA\nJPY\n2026-11-27\nTé 1.00\nTotal 1.00")),
    ["Unsupported currency"],
  );
});

test("amounts remain signed integer hundredths across supported currency formats", () => {
  for (const code of Object.keys(currencies)) {
    for (const value of ["1234.56", "1234,56", "1.234,56", "1,234.56"])
      assert.equal(cents(value, code), 123456);
    assert.equal(cents("2,3", code), 230);
    for (const value of ["1,23,4", "1,23.45", "1.00.00", "1.2345", "0.001"])
      assert.throws(() => cents(value, code));
  }
  assert.equal(cents("1.234.000", "COP"), 123400000);
  assert.equal(money(-123400000, "COP"), "−COP 1,234,000.00");
  assert.equal(money(230, "EUR"), "EUR 2.30");
  assert.throws(() => cents("12.500", "EUR"));
  assert.throws(() => cents("123", "JPY"));
  assert.throws(() => group("Trip", ["A", "B"], "ZZZ"));
});

test("matching and linking respect currency even after editing and reloading", () => {
  const source = parseReceipt(printed);
  const card = (currency) =>
    parseImport(
      JSON.stringify({
        version: 1,
        documents: [
          {
            id: "C",
            kind: "card",
            merchant: null,
            date: "2026-05-24",
            dateText: "24/05/2026",
            currency,
            rows: [
              {
                label: source.label,
                status: "posted",
                ref: "C1",
                time: null,
                amountText: "23,54 débito",
                cents: 2354,
              },
            ],
          },
        ],
      }),
    )[0];
  const me = personalBook(),
    trip = { ...group("Trip", ["Me", "Guest"], "MXN"), me: 0 };
  const data = fields(source, "EUR");
  assert.throws(() => reviewedEntry(source, data, trip, me), /group uses MXN/);
  assert.throws(
    () => reviewedEntry(source, fields(source, "MXN"), trip, me),
    /printed currency/,
  );
  const queue = [source, card("USD"), card("EUR")];
  const plan = reviewPlan(source, data, me, [me, trip], queue);
  assert.deepEqual(plan.links, [queue[2]]);
  assert.deepEqual(plan.matches, [queue[2]]);
  me.entries.push(plan.entry);
  const saved = restore(JSON.stringify({ version: 3, books: [me, trip] }));
  assert.equal(findPosted(card("USD"), saved).length, 0);
  assert.equal(findPosted(card("EUR"), saved).length, 1);
  assert.equal(findPosted(source, saved)[0].exact, true);
  assert.ok(!possibleRepeat({ ...plan.entry, currency: "USD" }, me.entries));
  assert.throws(() => settle({ ...trip, entries: me.entries }), /MXN/);
});

test("monthly categories, refunds, linked groups, budgets and income stay separate", () => {
  const me = personalBook(),
    trip = { ...group("Trip", ["Me", "Guest"], "EUR"), me: 0 };
  const row = {
    label: "Meal",
    date: "2026-05-24",
    category: "Food",
    amount: 500,
    currency: "USD",
    payer: 0,
    participants: [0],
    income: false,
  };
  me.entries.push(
    row,
    { ...row, currency: "EUR" },
    { ...row, currency: "EUR", amount: -130 },
    { ...row, currency: "USD", income: true },
  );
  trip.entries.push({
    ...row,
    currency: "EUR",
    payer: 1,
    participants: [0, 1],
    amount: 101,
  });
  me.budgets[budgetKey("2026-05", "EUR")] = 1200;
  me.budgets[budgetKey("2026-05", "USD")] = 3400;
  const books = restore(JSON.stringify({ version: 3, books: [me, trip] }));
  assert.deepEqual(books, [me, trip]);
  const eur = monthly(books, "2026-05", "EUR");
  assert.deepEqual(
    [eur.spent, eur.paid, eur.income, eur.categories.get("Food")],
    [421, 370, 0, 421],
  );
  assert.deepEqual([...eur.otherCurrencies], ["USD"]);
  const usd = monthly(books, "2026-05", "USD");
  assert.deepEqual([usd.spent, usd.paid, usd.income], [500, 500, 500]);
  assert.deepEqual(
    usd.activity.map((r) => r.index),
    [3, 0],
  );
  assert.equal(settle(trip).transfers[0].amount, 51);
  for (const change of [
    ([me]) => delete me.entries[0].currency,
    ([me]) => (me.viewCurrency = "XXX"),
    ([me]) => (me.budgets["2026-05:XXX"] = 1),
    ([, trip]) => delete trip.currency,
    ([, trip]) => (trip.entries[0].currency = "USD"),
  ]) {
    const copy = structuredClone(books);
    change(copy);
    assert.throws(() => restore(JSON.stringify({ version: 3, books: copy })));
  }
});

test("legacy local data moves to USD only on save, with budgets and references intact", () => {
  for (const version of [1, 2]) {
    const me = personalBook();
    delete me.viewCurrency;
    me.budgets["2026-05"] = 3000;
    const entry = {
      label: "Tea",
      amount: 310,
      participants: [0],
      payer: 0,
      date: "2026-05-18",
      category: "Food",
      income: false,
    };
    if (version === 2)
      entry.origins = [{ kind: "card", ref: "C1", scope: "Card 1" }];
    me.entries.push(entry);
    const trip = { ...group("Trip", ["A", "B"]), me: 0, entries: [entry] };
    delete trip.currency;
    const initial = JSON.stringify({ version, books: [me, trip] });
    const db = new Map([[storageKey, initial]]);
    const store = journalStore(() => ({
      getItem: (k) => db.get(k),
      setItem: (k, v) => db.set(k, v),
    }));
    assert.equal(db.get(storageKey), initial);
    assert.equal(store.books[1].currency, "USD");
    assert.equal(store.books[0].budgets["2026-05:USD"], 3000);
    assert.deepEqual(store.books[0].entries[0], { ...entry, currency: "USD" });
    store.save();
    assert.equal(JSON.parse(db.get(storageKey)).version, 4);
    assert.deepEqual(restore(db.get(storageKey)), store.books);
  }
});
