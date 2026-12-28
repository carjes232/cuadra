import { monthly, budgetKey, validDate } from "./journal.js";
import { currencyOptions, money } from "./money.js";
import { quoteText } from "./exchange.js";
import { escape } from "./html.js";

import { shiftMonth } from "./calendar.js";
export { shiftMonth };
const shortMonth = (month) =>
  [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][Number(month.slice(-2)) - 1];
const label = (c) => (c === "Other" ? "Uncategorized" : escape(c));

export function dashboard(books, month, combined = false) {
  if (!validDate(month + "-01")) throw Error("Choose a valid month.");
  const currency = books[0].viewCurrency;
  const trend = [];
  for (let i = -5; i <= 0; i++) {
    const day = shiftMonth(month, i);
    if (day)
      trend.push({ month: day, ...monthly(books, day, currency, combined) });
  }
  const current = trend.at(-1),
    previous = trend.at(-2);
  const complete = (report) => report?.activity.length && !report.missing;
  const change =
    complete(current) && complete(previous)
      ? current.spent - previous.spent
      : null;
  const breakdown = [...current.categories]
    .map(([category, total]) => {
      const rows = current.activity.filter(
        (row) =>
          !row.missing && !row.entry.income && row.entry.category === category,
      );
      const refunds = rows.reduce((n, row) => n - Math.min(row.share, 0), 0);
      return { category, total, refunds, gross: total + refunds };
    })
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  const uncategorized = current.activity.filter(
    (r) =>
      !r.entry.income &&
      r.entry.category === "Other" &&
      (r.share || r.originalShare),
  );
  const otherTotals = [...current.otherCurrencies].map((code) =>
    monthly(books, month, code),
  );
  const limits = categoryLimits(books[0], month, currency);
  for (const [category] of limits)
    if (!current.categories.has(category))
      breakdown.push({ category, total: 0, refunds: 0, gross: 0 });
  return {
    ...current,
    month,
    combined,
    trend,
    change,
    breakdown,
    limits,
    uncategorized,
    otherTotals,
    net: current.missing ? null : current.income - current.spent,
    limit: books[0].budgets[budgetKey(month, currency)],
  };
}

export function categoryLimits(personal, month, currency) {
  return new Map(
    personal.categoryBudgets
      .filter((b) => b.month === month && b.currency === currency)
      .map((b) => [b.category, b.limit]),
  );
}

export function budgetProgress(total, limit, currency) {
  const used = Math.max(0, total);
  const difference = money(Math.abs(limit - used), currency);
  return `<small class="limit-summary ${used > limit ? "over" : ""}">${difference} ${used > limit ? "over" : "left"} · ${money(limit, currency)} limit</small>
    <progress aria-label="Budget used" max="${limit}" value="${Math.min(used, limit)}"></progress>`;
}

// Zero is a shared baseline. Partial and absent months have distinct labels
// and don't distort the scale or the previous-month comparison.
function graph({ trend, currency }) {
  const values = trend.map((t) => (t.missing ? 0 : t.spent));
  const top = Math.max(0, ...values),
    bottom = Math.min(0, ...values);
  const scale = 80 / (top - bottom || 1);
  const zero = top || bottom ? 10 + top * scale : 90;
  return trend
    .map((t, i) => {
      const h = Math.abs(values[i]) * scale;
      const state = t.missing
        ? "Incomplete"
        : !t.activity.length
          ? "No entries"
          : money(t.spent, currency);
      const title =
        shortMonth(t.month) + " " + t.month.slice(0, 4) + " · " + state;
      return `<button class="trend-month" data-month="${t.month}" aria-label="${title}" aria-pressed="${i === trend.length - 1}">
      <svg aria-hidden="true" viewBox="0 0 40 100">
        <path d="M0 ${zero}h40" stroke="currentColor" opacity=".36"/>
        ${
          h
            ? `<rect x="6" y="${values[i] > 0 ? zero - h : zero}" width="28" height="${h}" rx="3" fill="currentColor"/>`
            : `<text x="20" y="55" fill="currentColor" text-anchor="middle">${t.missing ? "?" : t.activity.length ? "0" : "–"}</text>`
        }
      </svg>${shortMonth(t.month)}</button>`;
    })
    .join("");
}

export function period({ month, currency, combined }, datesOnly = false) {
  return `<div class="period">
    <div class="date-switch"><button id="prev-month" aria-label="Previous month">‹</button>
    <input aria-label="Month" id="month" type="month" min="0001-01" max="9999-12" value="${month}">
    <button id="next-month" aria-label="Next month">›</button></div>
    ${
      datesOnly
        ? ""
        : `<select aria-label="View currency" id="view-currency">${currencyOptions(currency)}</select>
    <button id="combine" aria-pressed="${combined}">${combined ? "Show " + currency + " only" : "All in " + currency}</button>`
    }
    </div>`;
}
export function overview(data, filter = null) {
  const {
    currency,
    spent,
    change,
    net,
    income,
    paid,
    combined,
    limit,
    otherCurrencies,
    missing,
    trend,
  } = data;
  const fmt = (v) => money(v, currency);
  const recent = trend.some((t) => t.activity.length);
  const changes =
    change === null
      ? missing
        ? "Some entries need a rate"
        : !data.activity.length
          ? "No entries this month"
          : trend.at(-2)?.missing
            ? "Previous month incomplete"
            : "No entries last month"
      : change === 0
        ? "Same as last month"
        : fmt(Math.abs(change)) +
          (change > 0 ? " more" : " less") +
          " than last month";
  const budget = limit
    ? `<span>${fmt(Math.abs(limit - Math.max(0, spent)))} ${spent > limit ? "over" : "left"} · ${fmt(limit)} budget</span>
      <progress aria-label="Budget used" max="${limit}" value="${Math.max(0, Math.min(spent, limit))}"></progress>
      ${spent < 0 ? `<small>${fmt(-spent)} in net refunds. Your limit stays the same.</small>` : ""}`
    : "";
  const chart = filter
    ? {
        currency,
        trend: trend.map((t) => ({
          ...t,
          spent: t.categories.get(filter) ?? 0,
        })),
      }
    : data;
  return `
    ${missing ? `<div class="coverage" role="status"><div><b>Partial totals</b><br>${missing} ${missing === 1 ? "entry needs" : "entries need"} a rate to be included.</div><button id="fix-rate">Review rates</button></div>` : ""}
    <div class="overview">
      <div class="spend">
        <b>${missing ? "Spending subtotal" : combined ? "Combined spending" : "Spent after refunds"} · ${currency}${!combined && otherCurrencies.size ? " only" : ""}</b>
        <strong id="spent">${fmt(spent)}</strong>
        <div class="comparison">${changes}</div>
        <div class="budget ${limit && !missing && spent > limit ? "over" : ""}">${missing ? "" : budget}
        ${combined ? `<small>${limit && !missing ? "Compared with the " + currency + " budget. " : ""}Original budgets stay separate.</small>` : ""}
        <button id="budget">${limit ? "Edit budget" : "Set monthly budget"}</button></div>
      </div>
      <div class="trend">
        ${
          recent
            ? `<div class="trend-label"><b>${filter ? label(filter) + " by month" : "Monthly spending"}</b><span id="trend-detail">Select a month</span></div>
        <div class="trend-plot">${graph(chart)}</div>`
            : `<div class="first-entry"><b>${otherCurrencies.size ? "Switch currencies to see your spending" : "Start with a purchase or income"}</b><small>${otherCurrencies.size ? "Select another currency below, or combine them above." : "Add a transaction or upload a sample receipt. Your six-month chart will appear here."}</small></div>`
        }
      </div>
      <div class="numbers">
        <div>Income <b id="income">${fmt(income)}</b></div>
        <div>Income − spending <b id="net">${net === null ? "Incomplete" : fmt(net)}</b></div>
        <div ${paid === spent ? "hidden" : ""}>Paid by me <b id="paid">${fmt(paid)}</b></div>
      </div>
    </div>
    ${otherCurrencies.size ? `<div class="other-currencies">${combined ? "Original spending" : "Other spending this month"} ${data.otherTotals.map((t) => `<button data-currency="${t.currency}">${money(t.spent, t.currency)} (${t.activity.length})</button>`).join("")}</div>` : ""}
    ${paid !== spent ? "<small>Spending counts your share. Paid by me includes what you covered for others, after refunds.</small>" : ""}`;
}

export function breakdown(data, filter) {
  const fmt = (v) => money(v, data.currency);
  const peak = Math.max(1, ...data.breakdown.map((c) => Math.abs(c.total)));
  return `<div class="breakdown">
    <div class="list-heading"><h2>By category</h2><button id="manage-categories" aria-label="Manage categories">Manage</button></div>
    ${
      data.breakdown.length
        ? data.breakdown
            .map(
              ({ category, total, refunds, gross }) => `
      <button data-filter="${escape(category)}" aria-pressed="${filter === category}">
        <span>${label(category)}</span><b>${fmt(total)}</b>
        ${
          data.limits.has(category)
            ? data.missing
              ? "<small>Budget comparison pending rates</small>"
              : budgetProgress(total, data.limits.get(category), data.currency)
            : `<progress aria-hidden="true" value="${Math.abs(total)}" max="${peak}"></progress>`
        }
        ${refunds ? `<small>${fmt(gross)} spent · ${fmt(refunds)} refunded</small>` : ""}
      </button>`,
            )
            .join("")
        : "<small>No spending to break down yet.</small>"
    }
    ${data.uncategorized.length ? `<button id="review-categories">Review categories (${data.uncategorized.length})</button>` : ""}
    </div>`;
}

export function activityList(data, filter, personal, source) {
  const fmt = (v) => money(v, data.currency);
  const rows = data.activity
    .map((row, i) => {
      const {
        entry: e,
        book,
        share,
        paid,
        index,
        originalShare,
        originalPaid,
        missing,
        key,
        quote,
        provider,
      } = row;
      if (filter && (missing || e.income || e.category !== filter)) return "";
      const foreign = e.currency !== data.currency;
      const original = (v) => money(v, e.currency);
      return `<article><div><b>${escape(e.label)}</b>${source(e)}
      <small>${e.date} · ${e.income ? "Income" : (e.amount < 0 ? "Refund · " : "") + label(e.category)}</small>
      ${book !== personal ? `<small>${escape(book.title)} · My share ${original(originalShare)} · I paid ${original(originalPaid)}</small>` : foreign ? `<small>Original · ${original(originalShare)}</small>` : ""}
      ${foreign && quote ? `<small>${key ? "Report rate" : "Group rate"} · ${quoteText(quote, provider)}</small>` : ""}
      ${e.exchange && !data.combined ? `<small>My share for settlement ${money(row.settlementShare, book.currency)} · ${quoteText(e.exchange, e.rateSource)}</small>` : ""}
      ${missing ? `<small class="missing">${row.invalidRate ? "Check the rate" : "Needs a rate"} · excluded</small>` : foreign && paid !== share ? `<small>I paid ${fmt(paid)}</small>` : ""}
    </div><strong>${missing ? "—" : (e.income ? "+" : "") + fmt(share)}</strong><div class="row-actions">
      ${key ? `<button data-rate="${i}">${missing ? "Add rate" : "Edit rate"}</button>` : ""}
      ${book === personal ? `${!e.income && e.amount > 0 && !e.occurrence ? `<button data-repeat-entry="${index}">Repeat</button>` : ""}<button data-edit="${index}">Edit</button><button data-remove="${index}">Remove</button>` : `<button data-view="${i}">View group</button>`}
    </div></article>`;
    })
    .join("");
  return `<div class="activity"><div class="list-heading"><h2>Activity</h2>
    ${filter ? `<button id="clear-filter">Clear filter · ${label(filter)} ×</button>` : ""}</div>
    ${rows || `<p>No ${filter ? label(filter) : data.currency} entries this month.</p>`}</div>`;
}
