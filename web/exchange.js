import { supported } from "./money.js";

// A quote is attached to one expense. Keep the direction and decimal text
// as entered, so an inverse quote never requires rounding a reciprocal.
export function quoteRate(value) {
  const rate = typeof value === "string" ? value.trim().replace(",", ".") : "";
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,10})?$/.test(rate) || !/[1-9]/.test(rate))
    throw Error(
      "Enter a positive rate with up to 8 whole digits and 10 decimal places. Leave out thousands separators.",
    );
  return rate;
}

export function quoteText({ from, to, rate }, provider) {
  return (
    "1 " +
    from +
    " = " +
    rate +
    " " +
    to +
    (provider === "frankfurter" ? " · Frankfurter" : "")
  );
}

function ratio(source, base, quote) {
  if (
    !supported(source) ||
    !supported(base) ||
    source === base ||
    !quote ||
    typeof quote !== "object" ||
    Object.keys(quote).length !== 3 ||
    !(
      (quote.from === source && quote.to === base) ||
      (quote.from === base && quote.to === source)
    )
  )
    throw Error(
      "Enter the exchange rate between " + source + " and " + base + ".",
    );
  const rate = quoteRate(quote.rate);
  if (rate !== quote.rate) throw Error("Invalid saved exchange rate.");
  const [whole, decimals = ""] = rate.split(".");
  const units = BigInt(whole + decimals);
  const scale = 10n ** BigInt(decimals.length);
  return quote.from === source ? [units, scale] : [scale, units];
}

function bounded(n) {
  if (n < -9999999999n || n > 9999999999n)
    throw Error(
      "The converted amount or share exceeds 99,999,999.99. Check the rate direction.",
    );
  return Number(n);
}

export function convertTotal(amount, source, base, quote) {
  if (!Number.isSafeInteger(amount) || !amount)
    throw Error("Check the original amount.");
  const [num, den] = ratio(source, base, quote);
  const rounded = (BigInt(Math.abs(amount)) * num + den / 2n) / den;
  if (!rounded)
    throw Error("This converts to zero. Check the amount and rate direction.");
  return bounded(amount < 0 ? -rounded : rounded);
}

// The engine validates the original amounts and participant lists first.
// Sum exact per-person fractions before converting. Converting the original
// rounded shares could multiply one leftover cent into thousands of cents.
export function convertedSplit(count, entry, base) {
  const { amount, currency, exchange } = entry;
  const total = convertTotal(amount, currency, base, exchange);
  const [num, den] = ratio(currency, base, exchange);
  const lines = entry.items ?? [entry];
  const sign = amount < 0 ? -1n : 1n;
  // One common multiple for the distinct split sizes (at most 50 lines).
  const sizes = new Set(lines.map((line) => line.participants.length));
  let multiple = 1n;
  for (const size of sizes) multiple *= BigInt(size);
  const weights = Array(count).fill(0n);
  for (const line of lines) {
    const part =
      BigInt(line.amount) *
      sign *
      (multiple / BigInt(line.participants.length));
    for (const id of line.participants) weights[id] += part;
  }
  const divisor = multiple * den;
  const portions = weights.map((weight, id) => {
    const value = weight * num;
    // BigInt division truncates toward zero. Use floor even for discounts.
    const remainder = ((value % divisor) + divisor) % divisor;
    return { id, remainder, units: (value - remainder) / divisor };
  });
  const left =
    BigInt(Math.abs(total)) - portions.reduce((sum, p) => sum + p.units, 0n);
  const ranked = [...portions].sort((a, b) =>
    a.remainder === b.remainder
      ? a.id - b.id
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  for (let i = 0; i < left; i++) ranked[i].units++;
  return {
    amount: total,
    shares: portions.map((p) => bounded(p.units * sign)),
  };
}
