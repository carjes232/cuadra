import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchRate,
  lookupDay,
  rememberRate,
  cachedRate,
} from "../web/daily-rate.js";
import { group, settle } from "../web/engine.js";
import { localDate, personalBook, restore } from "../web/journal.js";
import { example } from "../web/inbox-example.js";
import { parseImport } from "../web/imports.js";
import { currencies } from "../web/money.js";

const request = { from: "EUR", to: "USD", date: "2025-03-07" };
const reply = { base: "EUR", quote: "USD", date: request.date, rate: 1.135 };
const exchange = { from: "EUR", to: "USD", rate: "1.135" };
const trip = () => ({ ...group("Trip", ["Me", "Guest"], "USD", true), me: 0 });
const entry = {
  label: "Tram",
  amount: 100,
  payer: 1,
  category: "Travel",
  currency: "EUR",
  participants: [0, 1],
  income: false,
  date: request.date,
  exchange,
};

test("a lookup sends only the requested pair and day with no credentials or redirects", async () => {
  for (const from of Object.keys(currencies)) {
    for (const to of Object.keys(currencies)) {
      if (from === to) continue;
      const value = await fetchRate(
        { ...request, from, to, label: "Private", amount: 50, notes: "Ignore" },
        async (url, options) => {
          assert.equal(
            url,
            `https://api.frankfurter.dev/v2/rate/${from}/${to}?date=2025-03-07`,
          );
          assert.deepEqual(options, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            cache: "no-store",
            redirect: "error",
          });
          return Response.json({ ...reply, base: from, quote: to });
        },
      );
      assert.equal(value, "1.135");
    }
  }
});

test("invalid, same-currency, future or unsupported requests never leave the device", async () => {
  assert.ok(lookupDay(localDate()));
  let count = 0;
  for (const change of [
    { from: "USD" },
    { from: "EUR/GBP" },
    { to: "usd" },
    { to: "JPY" },
    { date: "2025-02-29" },
    { date: "9999-01-01" },
    { date: "1930-01-01" },
    { date: "2025-03-07&value=100" },
    { date: "" },
    { date: null },
  ]) {
    await assert.rejects(
      fetchRate({ ...request, ...change }, () => count++),
      /Invalid rate/,
    );
  }
  assert.equal(count, 0);
});

test("reject wrong days, reversed pairs, bad rates, network failures and oversized replies", async () => {
  for (const bad of [
    { date: "2025-03-06" },
    { date: "2025-03-08" },
    { base: "USD", quote: "EUR" },
    { quote: "COP" },
    { rate: "1.135" },
    { rate: null },
    { rate: 0 },
    { rate: -1 },
    { rate: 0.00000000001 },
    { rate: 100000000 },
    { rate: true },
    { padding: "x".repeat(2048) },
  ]) {
    await assert.rejects(
      fetchRate(request, () => Response.json({ ...reply, ...bad })),
    );
  }
  for (const response of [
    Response.json(reply, { status: 429 }),
    new Response(JSON.stringify(reply)),
    Response.json([reply]),
    new Response("{", { headers: { "content-type": "application/json" } }),
    new Response(
      JSON.stringify(reply).replace("1.135", "1.13500000000000001"),
      { headers: { "content-type": "application/json" } },
    ),
  ])
    await assert.rejects(fetchRate(request, () => response));
  await assert.rejects(
    fetchRate(request, () => {
      throw Error("unavailable");
    }),
  );
  assert.equal(
    await fetchRate(request, () =>
      Response.json({ ...reply, rate: 0.00024313 }),
    ),
    "0.00024313",
  );
});

test("cache is bounded by group, direction and day, with a saved-reference fallback", () => {
  const book = trip();
  book.entries.push(structuredClone(entry));
  assert.equal(cachedRate(book, request), undefined);
  rememberRate(book, request, "1.20");
  assert.equal(cachedRate(book, request), "1.20");
  assert.equal(cachedRate(trip(), request), undefined);
  assert.equal(
    cachedRate(book, { ...request, from: "USD", to: "EUR" }),
    undefined,
  );
  assert.equal(cachedRate(book, { ...request, date: "2025-03-06" }), undefined);
  for (let i = 0; i < 64; i++) {
    const date = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    rememberRate(book, { ...request, date }, "1.25");
  }
  assert.equal(cachedRate(book, request), undefined);
  book.entries[0].rateSource = "frankfurter";
  const load = () =>
    restore(JSON.stringify({ version: 4, books: [personalBook(), book] }))[1];
  const saved = load();
  assert.deepEqual(saved, book);
  assert.equal(cachedRate(saved, request), "1.135");
  rememberRate(saved, request, "1.3");
  assert.equal(cachedRate(saved, request), "1.3");
  assert.equal(settle(saved).total, 114);
  assert.equal(cachedRate(load(), request), "1.135");
  book.entries[0].rateSource = "unknown";
  assert.throws(load);
  book.entries[0] = {
    ...entry,
    rateSource: "frankfurter",
    currency: "USD",
    exchange: undefined,
  };
  assert.throws(load);
  const injected = structuredClone(example);
  injected.documents[0].rateSource = "frankfurter";
  assert.throws(() => parseImport(JSON.stringify(injected)), /Unexpected/);
});
