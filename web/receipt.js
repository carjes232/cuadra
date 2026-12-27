import { parseImport, printedCents } from "./imports.js";
import { validDate } from "./journal.js";

const money = /^(.+?)\s+([-−]?\s*[$€£]?\s*[-−]?\s*\d[\d.,]*[.,]\d{2})$/;
const total =
  /^(?:(?:grand |order |importe )?total(?: amount| due| a pagar)?|amount due|balance due)\s*:?$/i;
const subtotal =
  /^(?:sub[\s-]*total|net total|cash|(?:debit|credit) card|change|tender(?:ed)?|balance|amount paid|card|payment|savings|suggested tips?)\b/i;
const datePattern =
  /\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/;
const timePattern = /\b(?:[01]\d|2[0-3]):[0-5]\d\b/;
const refPattern =
  /\b(?:ref(?:erence)?|receipt|ticket|invoice)(?: *(?:no\.?|number|#|:) *| +)(?=[a-z\d-]*\d)([a-z\d][a-z\d-]{1,31})\b/gi;
const unclear =
  "I couldn't find a clear list of items and one printed total. Try a closer photo or enter it manually.";

function currencyOf(text) {
  const codes = new Set(
    text
      .toUpperCase()
      .match(
        /\b(?:USD|EUR|GBP|CAD|AUD|NZD|MXN|COP|ARS|CLP|BRL|PEN|JPY|INR|CHF|CNY|HKD|SGD|SEK|NOK|DKK|PLN|CZK|THB|ZAR)\b/g,
      ),
  );
  if (text.includes("€")) codes.add("EUR");
  if (text.includes("£")) codes.add("GBP");
  if (codes.size > 1)
    throw Error(
      "This image shows multiple currencies. Check the receipt manually.",
    );
  return [...codes][0] ?? null;
}

function merchantOf(header) {
  const candidates = header.filter(
    (line) =>
      /\p{L}{3}/u.test(line) &&
      line.length <= 80 &&
      !datePattern.test(line) &&
      !timePattern.test(line) &&
      !/\b(?:synthetic|receipt|invoice|ticket|tel|phone|www|ref|cashier|welcome|usd|eur|qty|tax|total)\b|@|https?:|\d{4}/i.test(
        line,
      ),
  );
  // Prefer a short printed heading over fragments near the edge of a photo.
  return (
    candidates.find((line) => /^[\p{Lu}\d][\p{Lu}\d .’'&-]*$/u.test(line)) ??
    candidates[0] ??
    null
  );
}

// OCR text is evidence only. Require a printed total and pass every draft
// through the same shape, sign and range checks as assistant responses.
export function parseReceipt(text, scope) {
  if (!text || text.length > 24000) throw Error(unclear);
  const lines = text
    .split(/\r?\n/)
    .map((line) =>
      line.replace(/^[|:;§©\s]+|[|:;§\s]+$/g, "").replace(/\s+/g, " "),
    )
    .filter(Boolean);
  if (lines.length > 250 || lines.some((line) => line.length > 300))
    throw Error("Choose a shorter receipt or enter it manually.");
  if (
    lines.some((line) =>
      /\b(?:pending|card activity|bank statement|account summary)\b|\d[.,]\d{2}\s+(?:debit|credit)\b/i.test(
        line,
      ),
    )
  )
    throw Error(
      "This looks like card activity. Use a purchase receipt or enter a transaction manually.",
    );
  const rows = [],
    header = [];
  let finished = false;
  let skipped = false;
  for (const line of lines) {
    const clean = line.replace(/\s+(USD|GBP|EUR)$/i, "");
    const match = clean.match(money);
    if (!match) {
      if (!rows.length) header.push(line);
      else if (!finished && /\d/.test(line)) skipped = true;
      continue;
    }
    const label = match[1].replace(/\s+(USD|GBP|EUR)$/i, "").trim();
    const isTotal = total.test(label);
    if (isTotal && finished)
      throw Error("More than one total found. Use one receipt at a time.");
    if (finished || (!isTotal && subtotal.test(label))) continue;
    if (!/\p{L}/u.test(label)) {
      skipped = true;
      continue;
    }
    const amountText = match[2].replace(/[€£\s]/g, "");
    let cents;
    try {
      cents = printedCents(amountText, !isTotal);
    } catch {
      throw Error(
        "An amount is unclear. Try a sharper photo or enter it manually.",
      );
    }
    rows.push({
      label,
      amountText,
      cents,
      status: isTotal ? "total" : "item",
      time: null,
      ref: null,
    });
    finished = isTotal;
  }
  if (!finished || rows.length < 2) throw Error(unclear);
  const heading = header.join("\n");
  const dateText = heading.match(datePattern)?.[0] ?? null;
  const date = dateText?.replaceAll("/", "-");
  const last = rows.at(-1);
  last.time = heading.match(timePattern)?.[0] ?? null;
  // A generic heading like "Receipt USD" or "Receipt 2026-10-12" is
  // not a useful identifier for distinguishing repeat visits.
  last.ref =
    [...heading.matchAll(refPattern)].find(
      (m) => !datePattern.test(m[1]),
    )?.[1] ?? null;
  const doc = {
    id: "Receipt",
    kind: "receipt",
    merchant: merchantOf(header),
    dateText,
    date: validDate(date) ? date : null,
    currency: currencyOf(text),
    rows,
  };
  const [draft] = parseImport(
    JSON.stringify({ version: 1, documents: [doc] }),
    scope,
  );
  if (skipped) draft.skippedLines = true;
  return draft;
}
