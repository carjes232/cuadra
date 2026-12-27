import { allocation, group, settle, walletLabels } from "./engine.js";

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
export const personalBook = () => ({
  title: "My spending",
  people: ["Me"],
  wallets: [""],
  me: 0,
  entries: [],
  budgets: {},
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
export function monthly(books, month) {
  const result = {
    spent: 0,
    paid: 0,
    income: 0,
    categories: new Map(),
    activity: [],
  };
  for (const book of books) {
    if (book.me === null) continue;
    book.entries.forEach((entry, index) => {
      if (entry.date.slice(0, 7) !== month) return;
      const share = allocation(book.people.length, entry)[book.me];
      const paid = entry.payer === book.me ? entry.amount : 0;
      if (!share && !paid) return;
      if (entry.income) result.income += entry.amount;
      else {
        result.spent += share;
        result.paid += paid;
        if (share)
          result.categories.set(
            entry.category,
            (result.categories.get(entry.category) ?? 0) + share,
          );
      }
      result.activity.push({ book, entry, index, share, paid });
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
    [1, 2].includes(saved.version) &&
      Array.isArray(saved.books) &&
      saved.books.length,
  );
  return saved.books.map((raw, index) => {
    const book = index === 0 ? personalBook() : group(raw.title, raw.people);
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
      for (const [month, limit] of Object.entries(raw.budgets ?? {})) {
        requireValid(
          validDate(month + "-01") &&
            Number.isSafeInteger(limit) &&
            limit > 0 &&
            limit <= 9999999999,
        );
        book.budgets[month] = limit;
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
          label,
          amount,
          payer,
          participants,
          date,
          category,
          income,
        };
        if (origins !== undefined) {
          requireValid(
            saved.version === 2 &&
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
        return entry;
      },
    );
    settle(book);
    return book;
  });
}
