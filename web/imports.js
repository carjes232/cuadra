// Input is untrusted, including responses produced by a browser model.
// Only printed observations cross this boundary. People, accounts and approvals
// are supplied in Cuadra, never by the document.
import { cents, settlementFor } from "./engine.js";
import { validDate } from "./journal.js";
import { readCategory } from "./category-list.js";
import { normalizeDigits, supported } from "./money.js";

export const maxInput = 65536;
const normalize = (value) =>
  value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();

function check(ok, message) {
  if (!ok) throw Error(message);
}
function exact(value, keys) {
  check(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
    "Unexpected or missing fields. Use the inbox prompt and try again.",
  );
}
function field(value, name, length = 120) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.length <= length &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value),
    "Check " + name + " (up to " + length + " characters).",
  );
  return value.trim();
}
export function signedCents(value, currency) {
  const raw = value.trim().replace(/^−/, "-");
  return raw.startsWith("-")
    ? -cents(raw.slice(1), currency)
    : cents(raw, currency);
}
// Keep the original print as evidence. A symbol may corroborate a document
// currency, but a dollar sign alone never selects one.
export function printedCents(amountText, allowZero, currency) {
  for (const [symbol, code] of [
    ["€", "EUR"],
    ["£", "GBP"],
    ["S/", "PEN"],
    ["R$", "BRL"],
  ])
    check(
      !amountText.includes(symbol) || currency === code,
      "Check the printed currency.",
    );
  const raw = amountText
    .replace(/\s*(credit|debit|crédito|débito)$/i, "")
    .replace(/^(?:([-−]?)\s*(?:[€£]|S\/|R\$)\s*)|(?:\s*[€£])$/, "$1")
    .replace(/^\$[-−]/, "-$");
  const prefix = /^[-−]?(?:\$\s*)?/.exec(raw)[0];
  const digits = normalizeDigits(raw.slice(prefix.length), currency);
  if (allowZero && /^0+(?:\.0{1,2})?$/.test(digits)) return 0;
  return signedCents(prefix + digits);
}
function parseLine(row, receipt, currency) {
  exact(row, ["label", "amountText", "cents", "status", "time", "ref"]);
  const label = field(row.label, "the description");
  const amountText = field(row.amountText, "the printed amount", 48);
  const ref = row.ref === null ? null : field(row.ref, "the reference", 48);
  check(
    row.time === null ||
      (typeof row.time === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)),
    "Use HH:MM or null for the time.",
  );
  const states = receipt ? ["item", "total"] : ["posted", "pending", "unknown"];
  check(
    states.includes(row.status),
    "Check whether each row is a receipt item, total or statement entry.",
  );
  const item = row.status === "item";
  check(
    Number.isSafeInteger(row.cents) &&
      (item || row.cents !== 0) &&
      Math.abs(row.cents) <= 9999999999,
    "Use integer cents within range. Only receipt items can be zero.",
  );
  // Allow a credit printed as an unsigned number. Reject contradictory signs,
  // rounded values and mismatched digit strings before adding anything.
  const amount = printedCents(amountText, item, currency);
  check(
    Math.abs(amount) === Math.abs(row.cents) &&
      !(amount < 0 && row.cents > 0) &&
      !(/(?:credit|crédito)$/i.test(amountText) && row.cents > 0) &&
      !(/(?:debit|débito)$/i.test(amountText) && row.cents < 0),
    "The printed amount and signed cents disagree. Check the source.",
  );
  return {
    label,
    amountText,
    amount: row.cents,
    status: row.status,
    time: row.time,
    ref,
  };
}
export function parseImport(text, account = "Card 1") {
  check(
    typeof text === "string" &&
      text.length <= maxInput &&
      new TextEncoder().encode(text).length <= maxInput,
    "Use at most 64 KB of JSON.",
  );
  const scope = field(account, "a short account nickname", 32);
  let data;
  try {
    data = JSON.parse(
      text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, "$1"),
    );
  } catch {
    throw Error("Paste only the JSON response or choose a JSON file.");
  }
  exact(data, ["version", "documents"]);
  check(data.version === 1, "This inbox accepts version 1 only.");
  check(
    Array.isArray(data.documents) &&
      data.documents.length &&
      data.documents.length <= 10,
    "Include 1 to 10 documents.",
  );
  const seen = new Set();
  let count = 0;
  return data.documents.flatMap((doc) => {
    exact(doc, [
      "id",
      "kind",
      "merchant",
      "dateText",
      "date",
      "currency",
      "rows",
    ]);
    const id = field(doc.id, "the document ID", 24);
    check(
      /^[a-z\d_-]+$/i.test(id) && !seen.has(id),
      "Use unique document IDs with letters, digits, hyphens or underscores.",
    );
    seen.add(id);
    const receipt = doc.kind === "receipt";
    check(
      receipt || doc.kind === "card",
      "Use receipt or card for the document kind.",
    );
    const dateText =
      doc.dateText === null
        ? null
        : field(doc.dateText, "the printed date", 48);
    const merchant =
      doc.merchant === null ? null : field(doc.merchant, "the merchant");
    check(
      doc.date === null || validDate(doc.date),
      "Use a real date in YYYY-MM-DD format or null.",
    );
    check(
      doc.currency === null ||
        (typeof doc.currency === "string" && /^[A-Z]{3}$/.test(doc.currency)),
      "Use a three-letter currency or null.",
    );
    check(
      Array.isArray(doc.rows) &&
        doc.rows.length &&
        (count += doc.rows.length) <= 100,
      "Each document needs rows. Use at most 100 rows per import.",
    );
    const rows = doc.rows.map((row, i) => {
      try {
        return parseLine(row, receipt, doc.currency);
      } catch (err) {
        throw Error("Document " + id + ", row " + (i + 1) + ". " + err.message);
      }
    });
    const ambiguous = dateText?.match(/^(\d\d?)[./-](\d\d?)[./-]\d{2,4}$/);
    const date =
      !dateText ||
      (ambiguous && +ambiguous[1] <= 12 && +ambiguous[2] <= 12) ||
      (validDate(dateText) && doc.date !== dateText)
        ? null
        : doc.date;
    const make = (row, index, items) => ({
      id: receipt ? id : id + " · " + (index + 1),
      kind: doc.kind,
      scope,
      dateText,
      date,
      currency: doc.currency,
      ...row,
      label: receipt ? merchant || "" : row.label,
      items,
    });
    if (!receipt) return rows.map((row, index) => make(row, index));
    const totals = rows.filter((row) => row.status === "total");
    const items = rows.filter((row) => row.status === "item");
    check(
      totals.length === 1 && items.length && items.length <= 50,
      "Each receipt needs 1 to 50 items and exactly one printed total.",
    );
    const billable = items.filter((row) => row.amount !== 0);
    check(billable.length, "Check receipt " + id + ". Include a nonzero item.");
    const draft = make(totals[0], 0, billable);
    if (billable.length !== items.length)
      draft.zeroItems = items.filter((row) => row.amount === 0);
    return [draft];
  });
}

export function holds(draft) {
  const reasons = [];
  if (draft.status === "pending") reasons.push("Pending authorization");
  if (!draft.label) reasons.push("Missing merchant");
  if (!draft.date) reasons.push("Check date");
  if (!draft.currency) reasons.push("Check currency");
  else if (!supported(draft.currency)) reasons.push("Unsupported currency");
  if (
    draft.items &&
    draft.items.reduce((sum, r) => sum + r.amount, 0) !== draft.amount
  )
    reasons.push("Total mismatch");
  if (draft.items && draft.amount < 0)
    reasons.push("Receipt credit unsupported");
  if (!draft.items && draft.amount < 0) reasons.push("Classify credit");
  if (draft.status === "unknown") reasons.push("Check status");
  return reasons;
}

// A statement reference is scoped to the chosen account. Receipt numbers can
// repeat at different merchants. Never use the model's document ID as a key.
export function sourceOf(draft) {
  const origin = { kind: draft.kind, scope: draft.scope, ref: draft.ref };
  if (draft.kind === "receipt") {
    origin.merchant = draft.ref && draft.date ? draft.label : "";
    origin.date = draft.date;
  }
  return origin;
}
export function sameSource(a, b) {
  return (
    !!a.ref &&
    a.ref === b.ref &&
    a.kind === b.kind &&
    normalize(a.scope) === normalize(b.scope) &&
    (a.kind !== "receipt" ||
      (a.date === b.date &&
        !!a.date &&
        !!a.merchant &&
        normalize(a.merchant) === normalize(b.merchant)))
  );
}
export function sameCharge(a, b) {
  return (
    !!a.date &&
    a.date === b.date &&
    supported(a.currency) &&
    a.currency === b.currency &&
    a.amount === b.amount &&
    !!a.label &&
    normalize(a.label) === normalize(b.label)
  );
}
export function related(draft, pool) {
  return pool.filter(
    (other) =>
      other !== draft &&
      !other.dismissed &&
      (sameSource(sourceOf(draft), sourceOf(other)) ||
        sameCharge(draft, other)),
  );
}
export function findPosted(draft, books, except) {
  const key = draft.origin ?? sourceOf(draft);
  const matches = [];
  for (const book of books)
    for (const entry of book.entries) {
      if (entry === except) continue;
      const exact = entry.origins?.some((other) => sameSource(key, other));
      if (
        exact ||
        sameCharge(draft, {
          ...entry,
          amount: entry.income ? -entry.amount : entry.amount,
          currency: entry.currency ?? "USD",
        })
      )
        matches.push({ book, entry, exact: !!exact });
    }
  return matches;
}

// This is the only construction path from an inbox review to a journal row.
// The reviewed values are rechecked here even when the UI already showed a preview.
export function reviewedEntry(source, fields, book, personal) {
  check(source.status !== "pending", "Pending authorizations can’t be posted.");
  check(
    source.status !== "unknown" || fields.posted,
    "Check that this transaction has posted.",
  );
  check(
    supported(fields.currency),
    "Choose the currency printed on the document.",
  );
  check(
    !source.currency || source.currency === fields.currency,
    "The printed currency cannot be changed to " + fields.currency + ".",
  );
  check(
    !book.currency || book.currency === fields.currency || book.travel === true,
    "This group uses " +
      book.currency +
      ". Choose My spending, a matching group or a travel group.",
  );
  check(validDate(fields.date), "Choose a valid date from the source.");
  const category = readCategory(personal, fields.category, fields.newCategory);
  check(
    ["expense", "refund", "income"].includes(fields.type) &&
      (fields.type !== "income" || book === personal),
    "Choose how to record this transaction.",
  );
  if (source.items) {
    check(source.amount > 0, "Use a statement to record a receipt refund.");
    check(
      fields.type === "expense",
      "Use a purchase receipt. Record credits from a statement.",
    );
  } else {
    check(
      source.amount < 0 ? fields.type !== "expense" : fields.type === "expense",
      "Check the credit or debit direction against the source.",
    );
  }
  const sign = fields.type === "refund" ? -1 : 1;
  const ref =
    fields.ref === undefined
      ? source.ref
      : fields.ref.trim()
        ? field(fields.ref, "the reference", 48)
        : null;
  const label = field(fields.label, "the description");
  // Keep an existing receipt identity stable on rename. When the printed key
  // was incomplete, use the reviewed description for the new reference.
  const merchant = sourceOf(source).merchant || label;
  const entry = {
    label,
    date: fields.date,
    category,
    currency: fields.currency,
    ...(fields.exchange === undefined ? {} : { exchange: fields.exchange }),
    ...(fields.rateSource === undefined
      ? {}
      : { rateSource: fields.rateSource }),
    amount: sign * cents(fields.amount, fields.currency),
    income: fields.type === "income",
    payer: fields.payer,
    participants: fields.participants,
    origins: [
      sourceOf({
        ...source,
        ref,
        date: fields.date,
        label: merchant,
      }),
    ],
  };
  if (source.items) {
    entry.items = fields.items.map((row) => ({
      label: field(row.label, "each item"),
      amount: signedCents(row.amount, fields.currency),
      participants: row.participants,
    }));
    entry.participants = [
      ...new Set(entry.items.flatMap((row) => row.participants)),
    ].sort((a, b) => a - b);
    const diff =
      entry.amount - entry.items.reduce((sum, item) => sum + item.amount, 0);
    check(
      !diff,
      "Items differ from the printed total by " +
        (Math.abs(diff) / 100).toFixed(2) +
        ". Check the lines and total.",
    );
  }
  check(
    Number.isInteger(entry.payer),
    "Choose who paid or received the money.",
  );
  settlementFor(book, entry);
  return entry;
}

export function previewImport(text) {
  const drafts = parseImport(text);
  return drafts.map((d) => ({
    id: d.id,
    amountMinor: d.amount,
    currency: d.currency,
    ...(d.zeroItems ? { zeroItemCount: d.zeroItems.length } : {}),
    holds: holds(d),
    possibleMatches: related(d, drafts).map((m) => m.id),
  }));
}

// Recompute against all journals on confirmation. Only a reviewed receipt may
// absorb a matching posted charge. Never absorb a pending hold or a credit.
export function reviewPlan(source, fields, book, books, queue, editing) {
  const entry = reviewedEntry(source, fields, book, books[0]);
  if (editing) entry.origins = editing.origins;
  if (editing?.occurrence) entry.occurrence = editing.occurrence;
  const current = {
    ...source,
    origin: entry.origins[0],
    date: entry.date,
    currency: entry.currency,
    label: entry.label,
    amount: entry.income ? -entry.amount : entry.amount,
  };
  // Renaming a draft to "Dinner" should not hide the printed merchant.
  const printed = { ...current, label: source.label };
  const posted = findPosted(current, books, editing);
  for (const hit of findPosted(printed, books, editing)) {
    if (!posted.some((row) => row.entry === hit.entry)) posted.push(hit);
  }
  const equivalent = (other) =>
    sameCharge(current, other) || sameCharge(printed, other);
  // A correction must not bypass a duplicate of the extracted reference.
  if (
    posted.some((row) => row.exact) ||
    (!editing && findPosted(source, books).some((row) => row.exact))
  )
    throw Error(
      "This reference is already recorded. Check the journal or skip this draft.",
    );
  const matches = editing
    ? []
    : queue.filter(
        (other) =>
          other !== source &&
          !other.dismissed &&
          other.status !== "pending" &&
          (equivalent(other) || sameSource(current.origin, sourceOf(other))),
      );
  const links = matches.filter(
    (other) =>
      source.items &&
      other.status === "posted" &&
      other.kind === "card" &&
      equivalent(other) &&
      !findPosted(other, books).some((row) => row.exact),
  );
  const copiesOnly =
    matches.length > 0 &&
    matches.every((other) => sameSource(current.origin, sourceOf(other)));
  return { entry, posted, matches, links, copiesOnly };
}

export function resolveReview({ entry, posted, matches, links }, choice) {
  if (!posted.length && !matches.length) return { entry };
  if (choice === "separate") return { entry };
  const link = links.find((_, i) => choice === "link-" + i);
  if (!link || posted.length)
    throw Error(
      "Decide whether this is a separate purchase or the same payment.",
    );
  return {
    entry: { ...entry, origins: [...entry.origins, sourceOf(link)] },
    link,
  };
}
