import { localDate, validDate, shiftMonth } from "./calendar.js";
import { supported } from "./money.js";
import { categoryList } from "./category-list.js";

export const cycles = {
  weekly: { label: "Weekly", days: 7, year: 52 },
  fortnightly: { label: "Every two weeks", days: 14, year: 26 },
  monthly: { label: "Monthly", months: 1, year: 12 },
  quarterly: { label: "Quarterly", months: 3, year: 4 },
  yearly: { label: "Yearly", months: 12, year: 1 },
};

export const dayNumber = (date) => Date.parse(date) / 86400000;
const monthNumber = (date) =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

// Always count from the original day. A shortened February cannot shift March.
// Date-only UTC arithmetic avoids rounding a local day to 23 or 25 hours.
export function dueAt(schedule, index) {
  const { start, frequency } = schedule;
  const { days, months } = cycles[frequency];
  if (days) {
    const day = dayNumber(start) + index * days;
    return day > dayNumber("9999-12-31")
      ? null
      : new Date(day * 86400000).toISOString().slice(0, 10);
  }
  const month = shiftMonth(start.slice(0, 7), index * months);
  if (!month) return null;
  const next = shiftMonth(month, 1);
  const length = next ? dayNumber(next + "-01") - dayNumber(month + "-01") : 31;
  return (
    month +
    "-" +
    String(
      Math.min(length, schedule.billingDay ?? Number(start.slice(8))),
    ).padStart(2, "0")
  );
}

// Jump directly to the first due date on or after a date, even for old bills.
export function firstIndex(schedule, date) {
  if (date <= schedule.start) return 0;
  const { days, months } = cycles[schedule.frequency];
  if (days)
    return Math.ceil((dayNumber(date) - dayNumber(schedule.start)) / days);
  const index = Math.floor(
    (monthNumber(date) - monthNumber(schedule.start)) / months,
  );
  return index + Number(dueAt(schedule, index) < date);
}

function matches(schedule, date) {
  return (
    validDate(date) && dueAt(schedule, firstIndex(schedule, date)) === date
  );
}

const validAmount = (n) => Number.isSafeInteger(n) && n > 0 && n <= 9999999999;
function requireValid(ok) {
  if (!ok) throw Error("Invalid schedule or category budget.");
}

export function validateSchedule(raw, allowed) {
  const {
    id,
    label,
    start,
    frequency,
    kind,
    amount,
    currency,
    category,
    paused,
    skipped,
  } = raw;
  requireValid(
    Number.isSafeInteger(id) &&
      id > 0 &&
      typeof label === "string" &&
      label.trim() &&
      label.length <= 120 &&
      validDate(start) &&
      start >= "0001-01-01" &&
      typeof frequency === "string" &&
      Object.hasOwn(cycles, frequency) &&
      ["bill", "subscription"].includes(kind) &&
      validAmount(amount) &&
      supported(currency) &&
      allowed.has(category) &&
      typeof paused === "boolean" &&
      Array.isArray(skipped) &&
      new Set(skipped).size === skipped.length &&
      skipped.every((date) => matches(raw, date)),
  );
  const extra = {};
  // A detected series can start in February but normally renew on the 31st.
  if (raw.billingDay !== undefined) {
    requireValid(
      cycles[frequency].months &&
        Number.isInteger(raw.billingDay) &&
        raw.billingDay > Number(start.slice(8)) &&
        raw.billingDay <= 31 &&
        dueAt(raw, 0) === start,
    );
    extra.billingDay = raw.billingDay;
  }
  if (raw.patternLabel !== undefined) {
    requireValid(
      typeof raw.patternLabel === "string" &&
        raw.patternLabel.trim() &&
        raw.patternLabel.length <= 120,
    );
    extra.patternLabel = raw.patternLabel;
  }
  return {
    ...extra,
    id,
    label,
    start,
    frequency,
    kind,
    amount,
    currency,
    category,
    paused,
    skipped: [...skipped],
  };
}

export function restorePlanning(raw, allowed, version) {
  const { schedules, categoryBudgets } = raw;
  if (version < 6) {
    for (const list of [schedules, categoryBudgets])
      requireValid(list === undefined || (Array.isArray(list) && !list.length));
    return { schedules: [], categoryBudgets: [] };
  }
  requireValid(Array.isArray(schedules) && Array.isArray(categoryBudgets));
  const ids = new Set(),
    keys = new Set();
  return {
    schedules: schedules.map((s) => {
      if (version < 7)
        requireValid(
          s.billingDay === undefined && s.patternLabel === undefined,
        );
      const item = validateSchedule(s, allowed);
      requireValid(!ids.has(item.id));
      ids.add(item.id);
      return item;
    }),
    categoryBudgets: categoryBudgets.map(
      ({ month, currency, category, limit }) => {
        const key = JSON.stringify([month, currency, category]);
        requireValid(
          typeof month === "string" &&
            validDate(month + "-01") &&
            supported(currency) &&
            allowed.has(category) &&
            validAmount(limit) &&
            !keys.has(key),
        );
        keys.add(key);
        return { month, currency, category, limit };
      },
    ),
  };
}

export function linksBySchedule(books) {
  const links = new Map(books[0].schedules.map((s) => [s.id, new Map()]));
  for (const book of books)
    for (const entry of book.entries) {
      if (!entry.occurrence) continue;
      const { id, due } = entry.occurrence;
      const dates = links.get(id);
      requireValid(dates && !dates.has(due));
      dates.set(due, { book, entry });
    }
  return links;
}

export function checkOccurrences(books) {
  const links = linksBySchedule(books);
  for (const s of books[0].schedules) {
    const skipped = new Set(s.skipped);
    for (const [due, { entry }] of links.get(s.id))
      requireValid(
        !skipped.has(due) &&
          matches(s, due) &&
          entry.currency === s.currency &&
          !entry.income &&
          entry.amount > 0,
      );
  }
}

function add(totals, currency, amount) {
  const sum = (totals.get(currency) ?? 0) + amount;
  if (!Number.isSafeInteger(sum)) throw Error("Scheduled total too large.");
  totals.set(currency, sum);
}

// Each currency has its own forecast. No lookup or change to the journal.
export function scheduleReport(books, month, today = localDate()) {
  const links = linksBySchedule(books);
  const pending = new Map(),
    annual = new Map(),
    items = [],
    schedules = [];
  let dueCount = 0,
    oldest = null,
    subscriptions = 0;
  for (const s of books[0].schedules) {
    const recorded = links.get(s.id);
    const done = new Set([...recorded.keys(), ...s.skipped]);
    function nextOpen(from) {
      let i = firstIndex(s, from);
      let due = dueAt(s, i);
      while (due && done.has(due)) due = dueAt(s, ++i);
      return due;
    }
    const next = s.paused ? null : nextOpen(today);
    const first = s.paused ? null : nextOpen(s.start);
    const count = s.paused
      ? 0
      : firstIndex(s, today) +
        Number(matches(s, today)) -
        [...done].filter((date) => date <= today).length;
    dueCount += count;
    if (count && (!oldest || first < oldest.due))
      oldest = { schedule: s, due: first };
    schedules.push({
      schedule: s,
      next,
      count,
      first,
      hasHistory: done.size > 0,
    });
    if (s.kind === "subscription" && !s.paused) {
      subscriptions++;
      add(annual, s.currency, s.amount * cycles[s.frequency].year);
    }
    for (let i = firstIndex(s, month + "-01"); ; i++) {
      const due = dueAt(s, i);
      if (!due || !due.startsWith(month)) break;
      const link = recorded.get(due);
      const state = link ? "recorded" : done.has(due) ? "skipped" : "pending";
      if (state === "pending") {
        if (s.paused) continue;
        add(pending, s.currency, s.amount);
      }
      items.push({ schedule: s, due, state, link });
    }
  }
  items.sort(
    (a, b) => a.due.localeCompare(b.due) || a.schedule.id - b.schedule.id,
  );
  schedules.sort(
    (a, b) =>
      Number(a.schedule.paused) - Number(b.schedule.paused) ||
      (a.next ?? "~").localeCompare(b.next ?? "~"),
  );
  return { items, schedules, pending, annual, subscriptions, oldest, dueCount };
}

function ensureOpen(books, s, due) {
  if (
    !books[0].schedules.includes(s) ||
    s.paused ||
    !matches(s, due) ||
    s.skipped.includes(due) ||
    linksBySchedule(books).get(s.id).has(due)
  )
    throw Error("This charge is no longer open for review.");
}

export function skipCharge(books, s, due) {
  ensureOpen(books, s, due);
  s.skipped.push(due);
}

const normalize = (label) =>
  label.trim().toLowerCase().normalize("NFC").replace(/\s+/gu, " ");
// Nearby transactions are candidates for review only. A different merchant
// label on a receipt or a change in price must not hide a possible match.
export function candidates(personal, s, due, date, amount) {
  return personal.entries.filter(
    (e) =>
      !e.income &&
      e.amount > 0 &&
      e.currency === s.currency &&
      (e.occurrence?.id !== s.id || e.date === date) &&
      (e.amount === amount ||
        e.amount === s.amount ||
        normalize(e.label) === normalize(s.label) ||
        (s.patternLabel && normalize(e.label) === normalize(s.patternLabel))) &&
      [due, date].some(
        (day) => Math.abs(dayNumber(day) - dayNumber(e.date)) <= 7,
      ),
  );
}

export function recordCharge(
  books,
  s,
  due,
  { date, amount, category, existing, separate },
  today = localDate(),
) {
  ensureOpen(books, s, due);
  const personal = books[0];
  if (
    !validDate(date) ||
    date > today ||
    !validAmount(amount) ||
    !categoryList(personal).includes(category)
  )
    throw Error("Check the date, amount and category.");
  const nearby = candidates(personal, s, due, date, amount);
  const occurrence = { id: s.id, due };
  if (existing) {
    if (
      !nearby.includes(existing) ||
      existing.occurrence ||
      existing.date > today
    )
      throw Error("Choose an available expense.");
    existing.occurrence = occurrence;
    return existing;
  }
  if (nearby.length && !separate)
    throw Error("Check possible matches before posting a separate expense.");
  const entry = {
    label: s.label,
    currency: s.currency,
    category,
    date,
    amount,
    payer: 0,
    participants: [0],
    income: false,
    occurrence,
  };
  personal.entries.push(entry);
  return entry;
}

export function stopSchedule(books, s) {
  const schedules = books[0].schedules;
  if (!schedules.includes(s)) throw Error("Schedule unavailable.");
  for (const book of books)
    for (const entry of book.entries)
      if (entry.occurrence?.id === s.id) delete entry.occurrence;
  schedules.splice(schedules.indexOf(s), 1);
}
