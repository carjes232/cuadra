import { supported } from "./money.js";
import { quoteRate } from "./exchange.js";
import { localDate, validDate } from "./journal.js";

export function lookupDay(date) {
  return validDate(date) && date >= "1948-01-01" && date <= localDate();
}

// Only these three values can enter the URL. Never send document fields.
export async function fetchRate({ from, to, date }, request = fetch) {
  if (!supported(from) || !supported(to) || from === to || !lookupDay(date))
    throw Error("Invalid rate request.");
  const response = await request(
    `https://api.frankfurter.dev/v2/rate/${from}/${to}?date=${date}`,
    {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      redirect: "error",
    },
  );
  if (
    !response.ok ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    throw Error("Rate unavailable.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0,
    text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 2048) {
      await reader.cancel();
      throw Error("Rate response too large.");
    }
    text += decoder.decode(value, { stream: true });
  }
  // Use the original numeric token where available. Don't silently round
  // a long decimal to fit the precision allowed by the settlement engine.
  const data = JSON.parse(text + decoder.decode(), (key, value, context) => {
    if (key !== "rate") return value;
    if (typeof value !== "number") throw Error("Invalid daily rate.");
    return quoteRate(context?.source ?? String(value));
  });
  if (
    data?.base !== from ||
    data.quote !== to ||
    data.date !== date ||
    typeof data.rate !== "string"
  )
    throw Error("No matching rate.");
  return data.rate;
}

// A group can reuse exact matches in this tab. After reload only confirmed
// reference rates in the saved journal are available. Manual rates stay manual.
const recent = new WeakMap();
export function rememberRate(book, { from, to, date }, value) {
  let rates = recent.get(book);
  if (!rates) recent.set(book, (rates = new Map()));
  const key = [from, to, date].join("/");
  rates.delete(key);
  rates.set(key, value);
  if (rates.size > 64) rates.delete(rates.keys().next().value);
}

export function cachedRate(book, { from, to, date }) {
  return (
    recent.get(book)?.get([from, to, date].join("/")) ??
    book.entries.findLast(
      (e) =>
        e.rateSource === "frankfurter" &&
        e.date === date &&
        e.exchange?.from === from &&
        e.exchange.to === to,
    )?.exchange.rate
  );
}

// Wait for date and currency edits to settle. Terminate on dismissal, input or
// timeout, including when a worker cannot start or its network request stalls.
export function requestRate(pair, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(null);
    let worker;
    const finish = (rate = null) => {
      clearTimeout(start);
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      worker?.terminate();
      resolve(rate);
    };
    const cancel = () => finish();
    const timeout = setTimeout(cancel, 9000);
    const start = setTimeout(() => {
      try {
        worker = new Worker("/rate-worker.js", { type: "module" });
        worker.onerror = worker.onmessageerror = cancel;
        worker.onmessage = ({ data }) => finish(data);
        worker.postMessage(pair);
      } catch {
        cancel();
      }
    }, 450);
    signal.addEventListener("abort", cancel, { once: true });
  });
}
