import { parseImport } from "./imports.js";
import { validDate } from "./calendar.js";
import { cents, decimal, supported } from "./money.js";

export const maxCsv = 256 * 1024;
function split(text, sep) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
    } else if (c === sep || c === "\n") {
      row.push(field.trim());
      field = "";
      closed = false;
      if (row.length > 50) throw Error("Use at most 50 columns.");
      if (c === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (c === '"' || closed)
      throw Error("Check CSV quotes and separators.");
    else field += c;
  }
  if (quoted) throw Error("Close the quoted CSV field.");
  return rows;
}
const names = {
  date: [
    "date",
    "transaction date",
    "posting date",
    "fecha",
    "fecha de operacion",
  ],
  label: [
    "description",
    "merchant",
    "payee",
    "concepto",
    "descripcion",
    "comercio",
    "detalle",
  ],
  amount: ["amount", "importe", "valor", "monto"],
  debit: ["debit", "debito", "cargo"],
  credit: ["credit", "credito", "abono"],
  currency: ["currency", "moneda", "divisa"],
  ref: ["reference", "ref", "transaction id", "referencia"],
  status: ["status", "estado"],
};
const norm = (s) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
export function bankRows(
  text,
  { direction = "", order = "iso", currency = "", scope = "Card 1" } = {},
) {
  if (new TextEncoder().encode(text).length > maxCsv)
    throw Error("Choose a CSV up to 256 KB.");
  text = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^\n+/, "");
  const first = text.split("\n")[0];
  const sep = [",", ";", "\t"].sort(
    (a, b) => first.split(b).length - first.split(a).length,
  )[0];
  const [header, ...rows] = split(text, sep);
  if (!rows.length || rows.length > 100)
    throw Error("Include a header and 1–100 transactions.");
  const keys = header.map((h) =>
    Object.keys(names).find((k) => names[k].includes(norm(h))),
  );
  const used = keys.filter(Boolean);
  if (new Set(used).size !== used.length)
    throw Error("Remove duplicate bank columns.");
  const signed = used.includes("amount");
  if (
    !used.includes("date") ||
    !used.includes("label") ||
    (signed
      ? used.includes("debit") || used.includes("credit")
      : !used.includes("debit") || !used.includes("credit"))
  )
    throw Error(
      "Use Date, Description and either Amount or both Debit and Credit.",
    );
  if (signed && !["negative", "positive"].includes(direction))
    throw Error("Choose whether spending is negative or positive.");
  return rows.map((row, i) => {
    try {
      if (row.length !== keys.length)
        throw Error("Check the number of columns.");
      const get = (key) => row[keys.indexOf(key)] || "";
      let date = get("date");
      if (order !== "iso") {
        const m = date.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
        if (!m || !["dmy", "mdy"].includes(order))
          throw Error("Check the date format.");
        date = [
          m[3],
          m[order === "dmy" ? 2 : 1].padStart(2, "0"),
          m[order === "dmy" ? 1 : 2].padStart(2, "0"),
        ].join("-");
      }
      if (!validDate(date)) throw Error("Check the date format.");
      const code = get("currency").toUpperCase() || currency;
      if (!supported(code))
        throw Error("Choose a supported currency for missing values.");
      let amount;
      if (signed) {
        const raw = get("amount");
        if (!/^[+−-]?\d[\d.,]*$/.test(raw))
          throw Error("Use a signed numeric amount.");
        amount =
          cents(raw.replace(/^[+−-]/, ""), code) *
          (/^[-−]/.test(raw) === (direction === "negative") ? 1 : -1);
      } else {
        const value = (k) =>
          !get(k) || /^0(?:[.,]0{1,2})?$/.test(get(k))
            ? 0
            : cents(get(k), code);
        const out = value("debit"),
          incoming = value("credit");
        if (!!out === !!incoming)
          throw Error("Fill only Debit or Credit with a nonzero amount.");
        amount = out || -incoming;
      }
      const state = norm(get("status"));
      const status = ["pending", "pendiente", "hold"].includes(state)
        ? "pending"
        : ["posted", "completed", "contabilizado", "completado"].includes(state)
          ? "posted"
          : "unknown";
      if (state && status === "unknown")
        throw Error("Unrecognized status. Check the row before importing.");
      const doc = {
        id: "Bank" + (i + 1),
        kind: "card",
        merchant: null,
        date,
        dateText: date,
        currency: code,
        rows: [
          {
            label: get("label"),
            amountText: decimal(Math.abs(amount)),
            cents: amount,
            status,
            ref: get("ref") || null,
            time: null,
          },
        ],
      };
      const [draft] = parseImport(
        JSON.stringify({ version: 1, documents: [doc] }),
        scope,
      );
      return { ...draft, via: "Bank CSV" };
    } catch (err) {
      throw Error("Transaction " + (i + 1) + " · " + err.message);
    }
  });
}
