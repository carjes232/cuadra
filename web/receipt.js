import { parseImport, printedCents } from "./imports.js";
import { validDate } from "./journal.js";
import { currencies } from "./money.js";

// Recognize common out-of-scope codes too so a known foreign amount stays blocked.
const codes =
  Object.keys(currencies).join("|") +
  "|AUD|NZD|CLP|JPY|INR|CHF|CNY|HKD|SGD|SEK|NOK|DKK|PLN|CZK|THB|ZAR|UYU|DOP|CRC|GTQ|PYG|BOB|HNL|VES";
const suffix = new RegExp("\\s+(?:" + codes + ")$", "i");
const price =
  /^(.+?)\s+([-−]?\s*(?:R\$|S\/|[$€£])?\s*[-−]?\s*\d[\d.,]*\d\s*[€£]?)$/;
const total =
  /^(?:(?:grand |order |importe |valor |monto )?total(?: amount| due| a pagar| venta| factura)?|amount due|balance due|(?:importe |valor )?a pagar)\s*:?$/i;
const subtotal =
  /^(?:sub[\s-]*total|net total|cash|(?:debit|credit) card|change|tender(?:ed)?|balance|amount paid|card|payment|savings|suggested tips?|efectivo|cambio|vuelto|recibido|tarjeta|pagado|pago|ahorro|base imponible|propina sugerida|servicio sugerido)\b/i;
const datePattern =
  /\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/;
const timePattern = /\b(?:[01]\d|2[0-3]):[0-5]\d\b/;
const refPattern =
  /\b(?:ref(?:erence|erencia)?|receipt|ticket|invoice|factura|boleta|recibo|folio)(?: *(?:n[oº°ú]\.?|número|number|#|:) *| +)(?=[a-z\d-]*\d)([a-z\d][a-z\d-]{1,31})\b/gi;
const unclear =
  "I couldn't find a clear list of items and one printed total. Try a closer photo or enter it manually.";

function currencyOf(text) {
  // An item named "Pen" is not evidence for Peruvian soles.
  const markers = text.replace(/^[ \t]*pen[ \t]+[$€£]?[ \t]*\d.*$/gim, "");
  const found = new Set(
    markers.toUpperCase().match(new RegExp("\\b(?:" + codes + ")\\b", "g")),
  );
  if (text.includes("€")) found.add("EUR");
  if (text.includes("£")) found.add("GBP");
  if (/\bS\/\s*[-−]?\d/.test(text)) found.add("PEN");
  if (/\bR\$\s*[-−]?\d/.test(text)) found.add("BRL");
  if (/\bUS\$/.test(text)) found.add("USD");
  if (/\bMX\$/.test(text)) found.add("MXN");
  if (/\bpesos? colombianos?\b/i.test(text)) found.add("COP");
  if (/\bpesos? mexicanos?\b/i.test(text)) found.add("MXN");
  if (/\bpesos? argentinos?\b/i.test(text)) found.add("ARS");
  if (/\bd[oó]lares estadounidenses\b/i.test(text)) found.add("USD");
  if (/\beuros?\b/i.test(text)) found.add("EUR");
  if (found.size > 1)
    throw Error(
      "This image shows multiple currencies. Check the receipt manually.",
    );
  return [...found][0] ?? null;
}

function printedDate(value) {
  if (!value) return null;
  const parts = value.split(/[./-]/);
  let date = parts.join("-");
  if (parts[2].length === 4) {
    const [a, b, year] = parts;
    if (+a <= 12 && +b <= 12) return null;
    const [day, month] = +a > 12 ? [a, b] : [b, a];
    date = [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-");
  }
  return validDate(date) ? date : null;
}

function merchantOf(header) {
  const candidates = header.filter(
    (line) =>
      /\p{L}{3}/u.test(line) &&
      line.length <= 80 &&
      !datePattern.test(line) &&
      !/^(?:documento |comprobante |venta |datos? )?fictici[oa]s?\b/i.test(
        line,
      ) &&
      !timePattern.test(line) &&
      !suffix.test(" " + line) &&
      !/\b(?:synthetic|receipt|invoice|ticket|tel|phone|www|ref|cashier|welcome|qty|tax|total|factura|boleta|recibo|folio|prueba sin valor|ejemplo|cantidad|fecha|nit|ruc|rfc|iva|cajer[oa]|artículos?|moneda|pesos?|euros?|d[oó]lares)\b|@|https?:|\d{4}/i.test(
        line,
      ),
  );
  return (
    candidates.find((line) => /^[\p{Lu}\d][\p{Lu}\d .’'&-]*$/u.test(line)) ??
    candidates[0] ??
    null
  );
}

// Require decimal prices unless a whole-peso layout is explicit. A missing
// decimal in a tip or an order number should never become a guessed price.
function readPrice(line, currency) {
  const clean = line.replace(suffix, "").replace(/\b(?:US|MX)\$/gi, "$");
  const match = clean.match(price);
  if (!match) return null;
  const label = match[1].replace(suffix, "").trim();
  const amountText = match[2].replace(/\s/g, "");
  if (!/[.,]\d{2}[€£]?$/.test(amountText)) {
    if (!currency && total.test(label) && /\d[.,]\d{3}$/.test(amountText))
      throw Error(
        "Check the currency. For whole Colombian pesos, select COP under Currency if missing and read again. Otherwise enter manually.",
      );
    if (
      currency !== "COP" ||
      !/^(?:[-−]?\$?[-−]?)(?:\d{3,}|\d{1,3}(?:[.,]\d{3})+)$/.test(amountText) ||
      /^(?:ref|ticket|factura|recibo|boleta|nit|ruc|tel|orden|pedido|mesa|caja|folio|fecha|hora|documento|cajero)\b/i.test(
        label,
      )
    )
      return null;
  }
  return { label, amountText };
}

// OCR text is evidence only. Require a printed total and pass every draft
// through the same shape, sign and range checks as assistant responses.
export function parseReceipt(text, scope, hint = "") {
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
      /\b(?:pending|card activity|bank statement|account summary|pendiente|movimientos de (?:la )?(?:tarjeta|cuenta)|estado de cuenta|saldo disponible|extracto bancario)\b|\d[.,]\d{2}\s+(?:debit|credit|débito|crédito)\b/i.test(
        line,
      ),
    )
  )
    throw Error(
      "This looks like card activity. Use a purchase receipt or enter a transaction manually.",
    );
  const printed = currencyOf(text);
  if (printed && hint && printed !== hint)
    throw Error(
      "The receipt shows " + printed + ". Check the photo and currency choice.",
    );
  const currency = printed || hint || null;
  const rows = [],
    header = [];
  let finished = false;
  let skipped = false;
  for (const line of lines) {
    const match = readPrice(line, currency);
    if (!match) {
      if (!rows.length) header.push(line);
      else if (!finished && /\d/.test(line)) skipped = true;
      continue;
    }
    const { label, amountText } = match;
    const isTotal = total.test(label);
    if (isTotal && finished)
      throw Error("More than one total found. Use one receipt at a time.");
    if (
      finished ||
      (!isTotal &&
        (subtotal.test(label) ||
          /\b(?:iva|impuestos?)\b.*\bincluid[oa]s?\b/i.test(label)))
    )
      continue;
    if (!/\p{L}/u.test(label)) {
      skipped = true;
      continue;
    }
    let cents;
    try {
      cents = printedCents(amountText, !isTotal, currency);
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
  if (!finished || rows.length < 2) {
    // Only offer transcription repair after the statement and currency checks.
    const error = Error(unclear);
    if (lines.length && (!printed || Object.hasOwn(currencies, printed))) {
      error.repair = { printed };
    }
    throw error;
  }
  const heading = header.join("\n");
  const dateText = heading.match(datePattern)?.[0] ?? null;
  const last = rows.at(-1);
  last.time = heading.match(timePattern)?.[0] ?? null;
  last.ref =
    [...heading.matchAll(refPattern)].find(
      (m) => !datePattern.test(m[1]),
    )?.[1] ?? null;
  const doc = {
    id: "Receipt",
    kind: "receipt",
    merchant: merchantOf(header),
    dateText,
    date: printedDate(dateText),
    currency,
    rows,
  };
  const [draft] = parseImport(
    JSON.stringify({ version: 1, documents: [doc] }),
    scope,
  );
  if (skipped) draft.skippedLines = true;
  if (!printed && hint) draft.chosenCurrency = true;
  return draft;
}
