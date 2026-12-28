import { supported } from "./money.js";
import { convertedSplit } from "./exchange.js";
export { cents } from "./money.js";
function cleanLabel(value) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ");
}

// Manual entries have no receipt reference. A match is a prompt, never a deletion.
export function possibleRepeat(row, entries, editingIndex) {
  const label = cleanLabel(row.label).toLowerCase();
  const members = new Set(row.participants);
  return entries.some(
    (other, index) =>
      index !== editingIndex &&
      (row.currency ?? "USD") === (other.currency ?? "USD") &&
      other.amount === row.amount &&
      !!other.income === !!row.income &&
      (!other.date || !row.date || other.date === row.date) &&
      other.payer === row.payer &&
      other.participants.length === members.size &&
      other.participants.every((id) => members.has(id)) &&
      cleanLabel(other.label).toLowerCase() === label,
  );
}

export function walletLabels(people, labels) {
  const names = new Set(people.map((n) => n.toLowerCase()));
  const display = new Map();
  return labels.map((value) => {
    const name = cleanLabel(value);
    if (!name) return "";
    const key = name.toLowerCase();
    if (names.has("wallet · " + key))
      throw Error("Choose a wallet label distinct from participant names.");
    if (!display.has(key)) display.set(key, name);
    return display.get(key);
  });
}
export function group(title, names, currency = "USD", travel = false) {
  if (!supported(currency)) throw Error("Select a supported group currency.");
  if (typeof travel !== "boolean") throw Error("Invalid group type.");
  const people = names.map(cleanLabel);
  if (
    !title.trim() ||
    people.length < 2 ||
    people.some((n) => !n) ||
    new Set(people.map((n) => n.toLowerCase())).size !== people.length
  )
    throw Error(
      "Give the group a title and at least two different names. Check for duplicates or empty entries.",
    );
  return {
    title: title.trim(),
    currency,
    travel,
    people,
    wallets: people.map(() => ""),
    entries: [],
    repayments: [],
  };
}
export function allocation(n, { amount, payer, participants, items }) {
  const ids = [...new Set(participants)].sort((a, b) => a - b);
  if (
    !Number.isSafeInteger(amount) ||
    !amount ||
    Math.abs(amount) > 9999999999 ||
    !ids.length ||
    ids.length !== participants.length ||
    [...ids, payer].some((i) => !Number.isInteger(i) || i < 0 || i >= n)
  )
    throw Error(
      "Check the amount, payer and participants. Pick at least one participant.",
    );
  const shares = Array(n).fill(0);
  if (items !== undefined) {
    if (!Array.isArray(items) || !items.length || items.length > 50)
      throw Error("Include 1 to 50 receipt items.");
    let sum = 0;
    const included = new Set();
    for (const item of items) {
      if (
        typeof item.label !== "string" ||
        !item.label.trim() ||
        item.label.length > 120 ||
        !Array.isArray(item.participants)
      )
        throw Error("Check each receipt item.");
      const line = allocation(n, {
        amount: item.amount,
        participants: item.participants,
        payer,
      });
      item.participants.forEach((i) => {
        included.add(i);
        shares[i] += line[i];
      });
      sum += item.amount;
    }
    if (
      sum !== amount ||
      included.size !== ids.length ||
      ids.some((i) => !included.has(i))
    )
      throw Error("The items must match the total and the people sharing it.");
    return shares;
  }
  ids.forEach(
    (id, i) =>
      (shares[id] =
        Math.sign(amount) *
        (Math.floor(Math.abs(amount) / ids.length) +
          Number(i < Math.abs(amount) % ids.length))),
  );
  return shares;
}
export function settlementFor(book, entry) {
  if (
    entry.rateSource !== undefined &&
    (entry.rateSource !== "frankfurter" || !entry.exchange)
  )
    throw Error("Invalid rate source.");
  const shares = allocation(book.people.length, entry);
  const source = entry.currency ?? "USD";
  if (!book.currency || source === book.currency) {
    if (entry.exchange !== undefined)
      throw Error("This expense does not use an exchange rate.");
    return { amount: entry.amount, shares };
  }
  if (book.travel !== true)
    throw Error(
      "This group uses " +
        book.currency +
        ". Choose a matching group or enable Travel mode.",
    );
  return convertedSplit(book.people.length, entry, book.currency);
}

export function settle({
  people,
  wallets,
  entries,
  repayments = [],
  currency = "USD",
  travel = false,
}) {
  if (!supported(currency)) throw Error("Unsupported group currency.");
  const buckets = new Map();
  const balances = people.map((name, i) => {
    const key = wallets[i] ? "w:" + wallets[i] : "p:" + i;
    if (!buckets.has(key))
      buckets.set(key, {
        name: wallets[i] ? "Wallet · " + wallets[i] : name,
        members: [],
        paid: 0,
        share: 0,
        net: 0,
      });
    const b = buckets.get(key);
    b.members.push(name);
    return b;
  });
  let total = 0;
  for (const entry of entries) {
    const { amount, shares } = settlementFor(
      { people, currency, travel },
      entry,
    );
    total += amount;
    balances[entry.payer].paid += amount;
    shares.forEach((share, i) => (balances[i].share += share));
  }
  const rows = [...buckets.values()];
  for (const b of rows) b.net = b.paid - b.share;
  // Repayments follow actual participants when wallets change. Historical
  // payments remain valid even if an expense is edited or removed later.
  if (!Array.isArray(repayments)) throw Error("Invalid repayment history.");
  if (repayments.length) {
    for (const b of rows) b.sent = b.received = 0;
    for (const { from, to, amount } of repayments) {
      if (
        ![from, to].every((i) => Number.isInteger(i) && balances[i]) ||
        from === to ||
        !Number.isSafeInteger(amount) ||
        amount < 1 ||
        amount > 9999999999
      )
        throw Error("Check the repayment amount and both people.");
      balances[from].sent += amount;
      balances[to].received += amount;
    }
    for (const b of rows) {
      if (![b.sent, b.received].every(Number.isSafeInteger))
        throw Error("Repayment total too large.");
      b.net += b.sent - b.received;
    }
  }
  if (
    ![total, ...rows.flatMap((b) => [b.net, b.paid, b.share])].every(
      Number.isSafeInteger,
    )
  )
    throw Error("Group total too large.");
  const debt = rows.filter((b) => b.net < 0).map((b) => ({ ...b }));
  const credit = rows.filter((b) => b.net > 0).map((b) => ({ ...b }));
  const transfers = [];
  let j = 0;
  for (const a of debt)
    while (a.net < 0) {
      const b = credit[j],
        amount = Math.min(-a.net, b.net);
      transfers.push({ from: a.name, to: b.name, amount });
      a.net += amount;
      b.net -= amount;
      if (!b.net) j++;
    }
  return { total, rows, transfers };
}
