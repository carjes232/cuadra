import { convertTotal, quoteRate, quoteText } from "./exchange.js";
import { cents, money, supported } from "./money.js";
import {
  cachedRate,
  lookupDay,
  rememberRate,
  requestRate,
} from "./daily-rate.js";

// Permission lasts only for this tab and this group. It is never serialized.
export const automatic = new WeakSet();
export const permissionText =
  "For this group until reload. Frankfurter receives the two currencies and purchase date. Your bank’s rate may differ.";

export function rateInput(root, editing, report = false) {
  let book, source, date, confirmedRate, reference, pending, previous;
  const $ = (selector) => root.querySelector(selector);
  const dialog = root.closest("dialog");
  function cancel() {
    pending?.abort();
    pending = undefined;
  }
  function dispose() {
    cancel();
    dialog.removeEventListener("close", dispose);
  }
  dialog.addEventListener("close", dispose);
  // Both "4,000" and "4.000" can be a grouped integer or a decimal.
  // Do not preview or post a guess when the two differ by a factor of 1000.
  function ambiguous() {
    const raw = $(".rate-value").value.trim();
    return raw !== confirmedRate && /^[1-9]\d{0,2}[.,]\d{3}$/.test(raw);
  }
  function chooseRate(value) {
    const input = $(".rate-value");
    reference = false;
    confirmedRate = input.value = value;
    lookup(false);
    root.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  }
  function pair() {
    const from = $(".direction").value;
    return { from, to: from === source ? book.currency : source, date };
  }
  function apply(value, origin) {
    reference = true;
    confirmedRate = $(".rate-value").value = value;
    $(".rate-status").textContent = origin + " · Frankfurter · " + date;
    $(".get-rate").hidden = !automatic.has(book);
    $(".get-rate").textContent = "Refresh rate";
  }
  // An explicit refresh may replace an existing value. Automatic lookups
  // only fill an empty field and never recalculate a posted expense.
  async function lookup(fill, refresh = false) {
    cancel();
    const request = pair();
    const enabled = automatic.has(book);
    const input = $(".rate-value");
    const status = $(".rate-status");
    const button = $(".get-rate");
    status.textContent = reference ? "Frankfurter · " + date : "";
    button.hidden = true;
    if (!lookupDay(date)) {
      if (enabled && !reference)
        status.textContent =
          "Choose a past date or today for a daily rate, or enter your own.";
      return;
    }
    const saved = cachedRate(book, request);
    if (!enabled) {
      if (saved && !input.value) {
        button.hidden = false;
        button.textContent = "Use cached rate · " + date;
        button.onclick = () => {
          apply(saved, "Cached");
          root.dispatchEvent(new Event("input", { bubbles: true }));
        };
      }
      return;
    }
    button.onclick = () => lookup(true, true);
    if (!refresh && (!fill || input.value)) {
      if (!reference && input.value && !ambiguous())
        status.textContent = report
          ? "Using your rate for this report."
          : "Using your rate for this expense.";
      button.hidden = false;
      button.textContent = reference
        ? "Refresh rate"
        : input.value
          ? "Replace with daily rate"
          : "Get daily rate";
      return;
    }
    if (saved && !refresh) {
      apply(saved, "Cached");
      return;
    }
    const error = () => {
      status.textContent =
        (reference ? "Frankfurter · " + date + ". " : "") +
        (navigator.onLine === false
          ? "Offline. "
          : "Could not get a matching rate. ") +
        (input.value ? "Kept your rate." : "Enter a rate or retry.");
      button.hidden = false;
      button.textContent = "Retry lookup";
    };
    if (navigator.onLine === false) return error();
    status.textContent = "Getting rate for " + date + "…";
    const controller = (pending = new AbortController());
    if (refresh) root.dispatchEvent(new Event("input", { bubbles: true }));
    const value = await requestRate(request, controller.signal);
    if (controller.signal.aborted || !root.isConnected || !dialog.open) return;
    pending = undefined;
    if (!value) {
      error();
      root.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    rememberRate(book, request, value);
    apply(value, "Daily rate");
    root.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function render() {
    cancel();
    root.replaceChildren();
    root.hidden =
      !book.travel || !supported(source) || source === book.currency;
    if (root.hidden) return;
    const base = book.currency;
    root.innerHTML = `<b>Exchange rate</b>
      <label class="travel-choice"><input type="checkbox" class="auto-rate">Auto-fill rates</label>
      <small>${report ? "For this dialog only. Frankfurter receives the currency pair and date." : permissionText}</small>
      <div class="rate-pair">
        <select aria-label="Rate direction" class="direction">
          <option value="${source}">1 ${source} =</option>
          <option value="${base}">1 ${base} =</option>
        </select>
        <input aria-label="Exchange rate" class="rate-value" inputmode="decimal" autocomplete="off" placeholder="Rate">
        <b class="quote-unit"></b>
      </div>
      <small class="rate-status" role="status"></small>
      <div class="rate-options" hidden>
        <small>Which rate did you mean?</small>
        <button type="button" class="whole-rate"></button>
        <button type="button" class="decimal-rate"></button>
      </div>
      <output aria-live="polite"></output>
      <button type="button" class="get-rate" hidden></button>`;
    const direction = $(".direction"),
      input = $(".rate-value"),
      toggle = $(".auto-rate");
    toggle.checked = automatic.has(book);
    toggle.oninput = () => {
      if (toggle.checked) automatic.add(book);
      else automatic.delete(book);
      lookup(true);
    };
    direction.value = editing?.exchange?.from ?? source;
    input.value = confirmedRate = editing?.exchange?.rate ?? "";
    reference = editing?.rateSource === "frankfurter";
    input.oninput = () => {
      reference = false;
      confirmedRate = undefined;
      lookup(false);
    };
    direction.oninput = () => {
      input.value = "";
      reference = false;
      confirmedRate = undefined;
      lookup(true);
    };
    previous = book.entries.findLast(
      (e) => e.currency === source && e.exchange && e !== editing,
    );
    if (previous) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "reuse-rate";
      button.textContent =
        "Use " + quoteText(previous.exchange) + " · " + previous.date;
      button.onclick = () => {
        direction.value = previous.exchange.from;
        chooseRate(previous.exchange.rate);
      };
      root.append(button);
    }
    lookup(true);
  }
  function read() {
    if (root.hidden) return undefined;
    if (pending) throw Error("Wait for the daily rate or enter your own.");
    if (ambiguous()) throw Error("Choose the intended exchange rate.");
    const { from, to } = pair();
    return { from, to, rate: quoteRate($(".rate-value").value) };
  }
  function update(target, code, amount, day) {
    if (book !== target || source !== code) {
      book = target;
      source = code;
      date = day;
      render();
    }
    if (root.hidden) return;
    if (date !== day) {
      date = day;
      if (reference) {
        $(".rate-value").value = "";
        confirmedRate = undefined;
        reference = false;
      }
      lookup(true);
    }
    const { from, to } = pair();
    $(".quote-unit").textContent = to;
    const reuse = $(".reuse-rate");
    if (reuse) {
      reuse.hidden =
        previous.exchange.from === from &&
        (previous.exchange.rate === $(".rate-value").value ||
          (!automatic.has(book) &&
            !$(".rate-value").value &&
            previous.rateSource &&
            previous.date === date));
    }
    const preview = $("output");
    preview.textContent = "";
    const options = $(".rate-options");
    options.hidden = !ambiguous();
    if (!options.hidden) {
      const [whole, fraction] = $(".rate-value").value.trim().split(/[.,]/);
      const decimal = (whole + "." + fraction)
        .replace(/0+$/, "")
        .replace(/\.$/, "");
      for (const [selector, value] of [
        [".whole-rate", whole + fraction],
        [".decimal-rate", decimal],
      ]) {
        const button = $(selector);
        button.textContent =
          "Use " + value + " " + $(".quote-unit").textContent;
        button.onclick = () => chooseRate(value);
      }
      return;
    }
    if (!$(".rate-value").value) return;
    try {
      const quote = read();
      if (!amount) return;
      const original = cents(amount, source);
      const converted = convertTotal(original, source, book.currency, quote);
      preview.textContent =
        money(original, source) +
        " → " +
        money(converted, book.currency) +
        (report ? " for this report" : " for settlement");
    } catch (err) {
      preview.textContent = err.message;
    }
  }
  return {
    read,
    update,
    dispose,
    get rateSource() {
      return !root.hidden && reference ? "frankfurter" : undefined;
    },
  };
}
