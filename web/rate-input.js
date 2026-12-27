import { convertTotal, quoteRate, quoteText } from "./exchange.js";
import { cents, money, supported } from "./money.js";

// Both the journal and the inbox use these controls. A quote belongs to
// just one destination group, purchase currency and direction.
export function rateInput(root, editing) {
  let book, source, confirmedRate;
  const $ = (selector) => root.querySelector(selector);
  // Both "4,000" and "4.000" can be a grouped integer or a decimal.
  // Do not preview or post a guess when the two differ by a factor of 1000.
  function ambiguous() {
    const raw = $(".rate-value").value.trim();
    return raw !== confirmedRate && /^[1-9]\d{0,2}[.,]\d{3}$/.test(raw);
  }
  function chooseRate(value) {
    const input = $(".rate-value");
    confirmedRate = value;
    input.value = value;
    root.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  }
  function render() {
    root.replaceChildren();
    root.hidden =
      !book.travel || !supported(source) || source === book.currency;
    if (root.hidden) return;
    const base = book.currency;
    root.innerHTML = `<b>Exchange rate</b>
      <small>Use the rate you agreed on. Enter digits without thousands separators.</small>
      <div class="rate-pair">
        <select aria-label="Rate direction" class="direction">
          <option value="${source}">1 ${source} =</option>
          <option value="${base}">1 ${base} =</option>
        </select>
        <input aria-label="Exchange rate" class="rate-value" inputmode="decimal" autocomplete="off" placeholder="Rate">
        <b class="quote-unit"></b>
      </div>
      <div class="rate-options" hidden>
        <small>Which rate did you mean?</small>
        <button type="button" class="whole-rate"></button>
        <button type="button" class="decimal-rate"></button>
      </div>
      <output aria-live="polite"></output>`;
    const direction = $(".direction"),
      input = $(".rate-value");
    direction.value = editing?.exchange?.from ?? source;
    input.value = confirmedRate = editing?.exchange?.rate ?? "";
    input.oninput = () => {
      confirmedRate = undefined;
    };
    direction.oninput = () => {
      input.value = "";
      confirmedRate = undefined;
    };
    const previous = book.entries.findLast(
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
  }
  function read() {
    if (root.hidden) return undefined;
    if (ambiguous()) throw Error("Choose the intended exchange rate.");
    const from = $(".direction").value;
    return {
      from,
      to: from === source ? book.currency : source,
      rate: quoteRate($(".rate-value").value),
    };
  }
  function update(target, code, amount) {
    if (book !== target || source !== code) {
      book = target;
      source = code;
      render();
    }
    if (root.hidden) return;
    $(".quote-unit").textContent =
      $(".direction").value === source ? book.currency : source;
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
        " for settlement";
    } catch (err) {
      preview.textContent = err.message;
    }
  }
  return { read, update };
}
