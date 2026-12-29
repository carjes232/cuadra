// The journal, split engine and version 1 import format use hundredths.
// Only add currencies that use two minor digits here.
export const currencies = Object.freeze({
  USD: "US dollar",
  EUR: "Euro",
  COP: "Colombian peso",
  MXN: "Mexican peso",
  PEN: "Peruvian sol",
  ARS: "Argentine peso",
  BRL: "Brazilian real",
  CAD: "Canadian dollar",
  GBP: "British pound",
});
export const supported = (code) =>
  typeof code === "string" && Object.hasOwn(currencies, code);
export const currencyOptions = (selected) =>
  Object.entries(currencies)
    .map(
      ([code, name]) =>
        `<option value="${code}"${selected === code ? " selected" : ""}>${code} · ${name}</option>`,
    )
    .join("");
export const decimal = (value) => (value / 100).toFixed(2);

export function money(value, code) {
  if (!supported(code)) throw Error("Select a supported currency.");
  const digits = decimal(Math.abs(value));
  const grouped = digits.replace(/\B(?=(\d{3})+\.)/g, ",");
  return (
    (value < 0 ? "−" : "") +
    (code === "USD" ? "$" + grouped : code + " " + grouped)
  );
}

// A single separator with three trailing digits stays ambiguous except in
// explicitly identified COP whole-peso amounts. Never infer a currency.
export function normalizeDigits(digits, code) {
  if (/^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(digits))
    return digits.replaceAll(",", "");
  if (/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(digits))
    return digits.replaceAll(".", "").replace(",", ".");
  if (code === "COP" && /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/.test(digits))
    return digits.replace(/[.,]/g, "");
  return digits;
}

export function cents(input, code) {
  let digits = input.trim().replace(/^\$\s*/, "");
  if (/^[-−]/.test(digits))
    throw Error("Enter a positive amount and choose Refund for a credit.");
  if (code) {
    if (!supported(code)) throw Error("Select a supported currency.");
    digits = normalizeDigits(digits, code).replace(/^(\d*),(\d)$/, "$1.$2");
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(digits.replace(/^\./, "0."));
  if (!match)
    throw Error(
      "Use an amount like 12.50 or 12,50 with up to two decimal digits.",
    );
  if (Number(match[1]) > 99999999) throw Error("Enter at most 99,999,999.99.");
  const value =
    Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
  if (!value) throw Error("Enter more than zero.");
  return value;
}

// Only item lines may be discounts. Purchase totals stay positive.
export function itemCents(input, code) {
  const value = input.trim();
  return /^[-−]/.test(value)
    ? -cents(value.slice(1), code)
    : cents(value, code);
}
