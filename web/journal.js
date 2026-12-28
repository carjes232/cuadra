import {
  allocation,
  group,
  settle,
  settlementFor,
  walletLabels,
} from "./engine.js";
import { supported } from "./money.js";
import { convertedSplit, quoteRate } from "./exchange.js";

export const categories = [
  "Other",
  "Food",
  "Home",
  "Transport",
  "Travel",
  "Shopping",
  "Health",
  "Leisure",
];
export const storageKey = "cuadra.journal";
export const budgetKey = (month, currency) => month + ":" + currency;
export const reportKey = (day, source, base) => [day, source, base].join(":");
export const personalBook = () => ({
  title: "My spending",
  viewCurrency: "USD",
  people: ["Me"],
  wallets: [""],
  me: 0,
  entries: [],
  budgets: {},
  reportRates: {},
});

// Use the device calendar. UTC may already be the next day.
export function localDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

// A group row belongs to exactly one book. Personal totals are projections, never copies.
export function monthly(books, month, currency = "USD", combined = false) {
  if (!supported(currency)) throw Error("Select a supported currency.");
  const result = {
    currency,
    otherCurrencies: new Set(),
    spent: 0,
    paid: 0,
    income: 0,
    categories: new Map(),
    activity: [],
    missing: 0,
  };
  for (const book of books) {
    if (book.me === null) continue;
    book.entries.forEach((entry, index) => {
      if (entry.date.slice(0, 7) !== month) return;
      let share = allocation(book.people.length, entry)[book.me];
      let paid = entry.payer === book.me ? entry.amount : 0;
      const settlement = entry.exchange ? settlementFor(book, entry) : null;
      const code = entry.currency ?? "USD";
      // A fractional source cent may become a nonzero share in settlement.
      // Keep the activity visible without adding that second currency to a budget.
      if (
        !share &&
        !paid &&
        !settlement?.shares[book.me] &&
        !(combined && currency !== code && entry.participants.includes(book.me))
      )
        return;
      const row = {
        book,
        entry,
        index,
        originalShare: share,
        originalPaid: paid,
        settlementShare: settlement?.shares[book.me],
      };
      if (code !== currency) {
        result.otherCurrencies.add(code);
        if (!combined) return;
        // A settlement share has already been rounded with the rest of its
        // group. Keep it exact, even if someone supplies a different report rate.
        let split;
        if (entry.exchange && book.currency === currency) {
          split = settlement;
          row.quote = entry.exchange;
          row.provider = entry.rateSource;
        } else {
          row.key = reportKey(entry.date, code, currency);
          // The quote retains its original direction and decimal precision.
          const reverse = reportKey(entry.date, currency, code);
          if (
            !books[0].reportRates?.[row.key] &&
            books[0].reportRates?.[reverse]
          )
            row.key = reverse;
          const rate = books[0].reportRates?.[row.key];
          if (rate) {
            row.quote = rate.exchange;
            row.provider = rate.rateSource;
            try {
              split = convertedSplit(
                book.people.length,
                { ...entry, exchange: rate.exchange },
                currency,
              );
            } catch {
              // An out-of-range conversion must never quietly become zero.
              row.invalidRate = true;
            }
          }
        }
        if (!split) {
          result.missing++;
          result.activity.push({ ...row, missing: true });
          return;
        }
        share = split.shares[book.me];
        paid = entry.payer === book.me ? split.amount : 0;
      }
      if (entry.income) result.income += share;
      else {
        result.spent += share;
        result.paid += paid;
        if (share)
          result.categories.set(
            entry.category,
            (result.categories.get(entry.category) ?? 0) + share,
          );
      }
      result.activity.push({ ...row, share, paid });
    });
  }
  result.activity
    .reverse()
    .sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  return result;
}

function requireValid(condition) {
  if (!condition) throw Error("Invalid saved journal.");
}

export function restore(text) {
  const saved = JSON.parse(text);
  requireValid(
    [1, 2, 3, 4].includes(saved.version) &&
      Array.isArray(saved.books) &&
      saved.books.length,
  );
  const legacy = saved.version < 3;
  function readCurrency(code) {
    if (legacy) {
      requireValid(code === undefined || code === "USD");
      return "USD";
    }
    requireValid(supported(code));
    return code;
  }
  return saved.books.map((raw, index) => {
    if (saved.version < 4 || !index)
      requireValid(raw.travel === undefined || raw.travel === false);
    else requireValid(typeof raw.travel === "boolean");
    const book =
      index === 0
        ? personalBook()
        : group(raw.title, raw.people, readCurrency(raw.currency), raw.travel);
    requireValid(
      Array.isArray(raw.wallets) && raw.wallets.length === book.people.length,
    );
    if (index) {
      requireValid(
        raw.me === null ||
          (Number.isInteger(raw.me) &&
            raw.me >= 0 &&
            raw.me < book.people.length),
      );
      book.me = raw.me;
      book.wallets = walletLabels(book.people, raw.wallets);
    } else {
      requireValid(
        raw.me === 0 &&
          raw.people.length === 1 &&
          raw.people[0] === "Me" &&
          raw.wallets[0] === "",
      );
      book.viewCurrency = readCurrency(raw.viewCurrency);
      if (raw.combined !== undefined) {
        requireValid(saved.version === 4 && typeof raw.combined === "boolean");
        book.combined = raw.combined;
      }
      for (const [key, value] of Object.entries(raw.reportRates ?? {})) {
        const [day, source, base] = key.split(":");
        const { exchange, rateSource } = value;
        const { from, to, rate } = exchange;
        requireValid(
          saved.version === 4 &&
            key === reportKey(day, source, base) &&
            validDate(day) &&
            supported(source) &&
            supported(base) &&
            source !== base &&
            ((from === source && to === base) ||
              (from === base && to === source)) &&
            quoteRate(rate) === rate &&
            (rateSource === undefined || rateSource === "frankfurter"),
        );
        book.reportRates[key] = { exchange: { from, to, rate } };
        if (rateSource) book.reportRates[key].rateSource = rateSource;
      }
      for (const [key, limit] of Object.entries(raw.budgets ?? {})) {
        const [month, code] = legacy ? [key, "USD"] : key.split(":");
        requireValid(
          supported(code) &&
            (legacy || key === budgetKey(month, code)) &&
            validDate(month + "-01") &&
            Number.isSafeInteger(limit) &&
            limit > 0 &&
            limit <= 9999999999,
        );
        book.budgets[budgetKey(month, code)] = limit;
      }
    }
    book.entries = raw.entries.map(
      ({
        label,
        amount,
        payer,
        participants,
        date,
        category,
        currency,
        exchange,
        rateSource,
        income,
        origins,
        items,
      }) => {
        requireValid(
          typeof label === "string" &&
            label.trim() &&
            Array.isArray(participants),
        );
        requireValid(validDate(date) && categories.includes(category));
        requireValid(
          typeof income === "boolean" &&
            (!income || (index === 0 && amount > 0)),
        );
        const entry = {
          currency: readCurrency(currency),
          label,
          amount,
          payer,
          participants,
          date,
          category,
          income,
        };
        if (exchange !== undefined) {
          requireValid(
            saved.version === 4 &&
              book.travel === true &&
              exchange &&
              Object.keys(exchange).length === 3,
          );
          const { from, to, rate } = exchange;
          entry.exchange = { from, to, rate };
        }
        if (rateSource !== undefined) {
          requireValid(entry.exchange && rateSource === "frankfurter");
          entry.rateSource = rateSource;
        }
        if (origins !== undefined) {
          requireValid(
            saved.version >= 2 &&
              Array.isArray(origins) &&
              origins.length &&
              origins.length <= 2,
          );
          requireValid(
            origins.length === 1 ||
              (origins[0].kind === "receipt" && origins[1].kind === "card"),
          );
          entry.origins = origins.map(
            ({ kind, scope, ref, merchant, date }) => {
              requireValid(
                ["card", "receipt"].includes(kind) &&
                  typeof scope === "string" &&
                  scope.trim() &&
                  scope.length <= 32,
              );
              requireValid(
                ref === null ||
                  (typeof ref === "string" && ref.trim() && ref.length <= 48),
              );
              if (kind === "receipt") {
                requireValid(
                  typeof merchant === "string" && merchant.length <= 120,
                );
                requireValid(date === null || validDate(date));
                return { kind, scope, ref, merchant, date };
              }
              return { kind, scope, ref };
            },
          );
        }
        if (items !== undefined) {
          requireValid(
            entry.origins?.[0].kind === "receipt" &&
              Array.isArray(items) &&
              !income &&
              amount > 0,
          );
          entry.items = items.map(({ label, amount, participants }) => ({
            label,
            amount,
            participants,
          }));
        }
        requireValid(entry.origins?.[0].kind !== "receipt" || entry.items);
        if (!index) allocation(1, entry);
        return entry;
      },
    );
    if (index) settle(book);
    return book;
  });
}
