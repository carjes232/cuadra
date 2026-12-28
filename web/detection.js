import { localDate } from "./calendar.js";
import {
  cycles,
  dayNumber,
  dueAt,
  firstIndex,
  linksBySchedule,
  stopSchedule,
} from "./schedules.js";

// Preserve numbers and word boundaries. Two plans from one merchant can be
// unrelated. No fuzzy merchant matching, conversion or cross-book joins.
const normalize = (label) =>
  (
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(" ");
const key = (e) => e.currency + ":" + normalize(e.label);

// Stopping a plan can turn its payment history back into a candidate.
// Respect the decision until a new purchase arrives or the user unhides it.
export function stopTracking(books, schedule, today = localDate()) {
  const labels = new Set([key(schedule)]);
  if (schedule.patternLabel)
    labels.add(
      key({ currency: schedule.currency, label: schedule.patternLabel }),
    );
  for (const e of books[0].entries)
    if (e.occurrence?.id === schedule.id) labels.add(key(e));
  stopSchedule(books, schedule);
  for (const h of detectRecurring(books, today))
    if (h.type === "repeat" && labels.has(key(h.latest)))
      h.latest.hiddenHint = "repeat";
}

// Fictional training histories. The classifier compares description words,
// variation in price, calendar error and short vs long billing intervals.
// Routine purchases are a separate class, even when they recur like clockwork.
const samples = [
  // Class, descriptions, sample amounts in cents, calendar errors in days, short cycle
  [
    "subscription",
    [
      "video streaming",
      "music subscription",
      "cloud storage",
      "software plan",
      "movie club",
      "digital membership",
    ],
    [990, 990, 990],
    [0, 0, 0],
  ],
  [
    "subscription",
    [
      "gym membership",
      "fitness club",
      "podcast premium",
      "streaming plan",
      "magazine subscription",
      "monthly pass",
    ],
    [1200, 1200, 1400],
    [0, 1, 0],
  ],
  [
    "subscription",
    [
      "suscripción películas",
      "música premium",
      "almacenamiento nube",
      "cuota gimnasio",
      "membresía mensual",
      "plan digital",
      "abono mensual",
    ],
    [1500, 1500, 1500],
    [1, 0, 1],
  ],
  [
    "subscription",
    ["weekly membership", "weekly subscription", "suscripción semanal"],
    [300, 300, 300],
    [0, 0, 0],
    true,
  ],
  [
    "bill",
    [
      "apartment rent",
      "insurance bill",
      "tuition",
      "internet broadband",
      "loan installment",
      "phone service",
      "alquiler vivienda",
      "arriendo",
      "seguro hogar",
    ],
    [4500, 4500, 4500],
    [0, 0, 0],
  ],
  [
    "bill",
    [
      "electricity bill",
      "water utilities",
      "energy bill",
      "gas utility",
      "phone bill",
      "electricidad",
      "factura agua",
      "servicios hogar",
      "factura luz",
    ],
    [4000, 4800, 4300],
    [0, 1, 2],
  ],
  [
    "bill",
    [
      "garden maintenance",
      "house cleaning",
      "childcare",
      "limpieza",
      "guardería",
    ],
    [2500, 2500, 2500],
    [0, 0, 0],
    true,
  ],
  [
    "routine",
    [
      "metro ride",
      "city bus",
      "subway fare",
      "tram ticket",
      "train fare",
      "taxi",
      "pasaje metro",
      "viaje autobús",
      "boleto tren",
      "parking",
    ],
    [250, 250, 250],
    [0, 0, 0],
    true,
  ],
  [
    "routine",
    [
      "coffee shop",
      "café",
      "lunch",
      "dinner",
      "restaurant",
      "almuerzo",
      "restaurante",
      "panadería",
      "bakery",
    ],
    [500, 500, 500],
    [0, 0, 0],
  ],
  [
    "routine",
    [
      "groceries",
      "supermarket",
      "shopping",
      "fuel",
      "gas station",
      "mercado",
      "supermercado",
      "gasolina",
      "tienda",
    ],
    [1800, 2500, 2100],
    [0, 1, 1],
    true,
  ],
  [
    "routine",
    [
      "card payment",
      "transfer",
      "purchase",
      "refund",
      "compra",
      "pago",
      "transferencia",
      "reembolso",
      "cash",
    ],
    [700, 1200, 920],
    [1, 2, 0],
  ],
];

function features(amounts, errors, short) {
  // A single step after two equal prices is different from a variable bill.
  const step = amounts.findIndex((n) => n !== amounts[0]);
  const stableStep =
    step >= 2 && amounts.slice(step).every((n) => n === amounts[step]);
  const prices = stableStep ? amounts.slice(0, step) : amounts;
  return [
    Math.min(2, 4 * (Math.max(...prices) / Math.min(...prices) - 1)),
    Math.sqrt(errors.reduce((n, e) => n + e * e, 0) / errors.length) / 2,
    short ? 0.35 : 0,
  ];
}
const training = samples.flatMap(([kind, labels, amounts, errors, short]) =>
  labels.map((label) => ({
    kind,
    words: normalize(label).split(" "),
    point: features(amounts, errors, short),
  })),
);
const vocabulary = new Set(training.flatMap((t) => t.words));
for (const generic of ["weekly", "monthly", "semanal", "mensual"])
  vocabulary.delete(generic);

function classify(label, amounts, fit) {
  const full = new Set(label.split(" "));
  const words = new Set([...full].filter((w) => vocabulary.has(w)));
  const point = features(amounts, fit.errors, cycles[fit.frequency].days);
  const neighbors = [];
  for (const t of training) {
    const overlap = t.words.filter((w) => words.has(w)).length;
    if (!overlap) continue;
    // Weight a complete phrase above an isolated word, e.g. a transit pass
    // vs a single ride. Frequency words alone cannot identify a merchant.
    const phrase = t.words.length > 1 && t.words.every((w) => full.has(w));
    const cosine = overlap / Math.sqrt(words.size * t.words.length);
    const distance = point.reduce((d, x, i) => d + (x - t.point[i]) ** 2, 0);
    neighbors.push({
      kind: t.kind,
      weight: (cosine ** 2 + Number(phrase)) / (1 + distance),
    });
  }
  // An unfamiliar vendor with a stable price can be a recurring expense.
  // Require evidence in the text before calling it a subscription.
  if (!neighbors.length) {
    if (cycles[fit.frequency].days && amounts.length < 4) return null;
    if (!/[\p{L}]{3}/u.test(label) || point[0] > 0.2 || point[1] > 0.5)
      return null;
    return "bill";
  }
  const votes = new Map();
  for (const { kind, weight } of neighbors
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5))
    votes.set(kind, (votes.get(kind) ?? 0) + weight);
  const [[kind, score], second] = [...votes].sort((a, b) => b[1] - a[1]);
  if (kind === "routine" || (second && second[1] >= score * 0.8)) return null;
  return kind;
}

// Compare complete consecutive runs, never select every fourth train ride.
// Try nearby nominal dates because a posting can shift over a weekend.
function fitCalendar(rows) {
  const days = rows.map((e) => dayNumber(e.date));
  const gap = days[1] - days[0];
  let best;
  for (const [frequency, cycle] of Object.entries(cycles)) {
    const tolerance = cycle.days ? 1 : 2;
    if (
      Math.abs(gap - (cycle.days ?? cycle.months * 30.44)) >
      2 * tolerance + (cycle.days ? 0 : 3)
    )
      continue;
    for (let offset = -tolerance; offset <= tolerance; offset++) {
      const start = new Date((days[0] + offset) * 86400000)
        .toISOString()
        .slice(0, 10);
      if (start < "0001-01-01" || start.startsWith("+")) continue;
      const day = Number(start.slice(8));
      // In short months consider the clipped 29th, 30th or 31st as well.
      const last = cycle.months && day >= 28 ? 31 : day;
      for (let billingDay = day; billingDay <= last; billingDay++) {
        const base = { frequency, start, billingDay };
        if (dueAt(base, 0) !== start) continue;
        const errors = days.map((d, i) => {
          const due = dueAt(base, i);
          return due ? Math.abs(d - dayNumber(due)) : Infinity;
        });
        if (errors.some((e) => e > tolerance)) continue;
        const cost = errors.reduce((n, e) => n + e * e, 0);
        if (!best || cost < best.cost) best = { ...base, errors, cost };
      }
    }
  }
  return best;
}

function detectSeries(history, today) {
  const latest = history.at(-1);
  const label = normalize(latest.label);
  if (!/\p{L}/u.test(label) || latest.label.length > 120) return;
  // A duplicate posting on a candidate date makes that date ambiguous.
  const rows = history.slice(-6);
  if (
    rows.some((e, i) => i && e.date === rows[i - 1].date) ||
    history.at(-7)?.date === rows[0].date
  )
    return;
  let fit;
  while (rows.length >= 3) {
    fit = fitCalendar(rows);
    if (fit) break;
    rows.shift();
  }
  if (!fit) return;
  const amounts = rows.map((e) => e.amount);
  if (Math.max(...amounts) > 2 * Math.min(...amounts)) return;
  const kind = classify(label, amounts, fit);
  if (!kind) return;
  const next = dueAt(fit, rows.length);
  // Historical evidence can still be reviewed. Never manufacture missed bills.
  const start = dueAt(fit, Math.max(rows.length, firstIndex(fit, today)));
  if (!start || start <= latest.date) return;
  const previous = amounts.at(-2);
  return {
    type: "repeat",
    rows,
    latest,
    kind,
    frequency: fit.frequency,
    start,
    next,
    billingDay:
      cycles[fit.frequency].months && Number(start.slice(8)) < fit.billingDay
        ? fit.billingDay
        : undefined,
    increase:
      latest.amount > previous && previous === amounts.at(-3)
        ? latest.amount - previous
        : 0,
  };
}

// The last linked purchase is stronger evidence than a similar description.
// A separate, unlinked price step needs a unique schedule, a stable baseline
// and an open renewal on approximately the same date.
function matchingDate(schedule, match) {
  if (
    schedule.paused ||
    match.latest.occurrence ||
    match.frequency !== schedule.frequency ||
    !match.increase ||
    match.latest.amount - match.increase !== schedule.amount
  )
    return;
  const date = match.latest.date;
  const index = firstIndex(schedule, date);
  const days = cycles[schedule.frequency].days ? 1 : 2;
  return [index, index - 1]
    .filter((i) => i >= 0)
    .map((i) => dueAt(schedule, i))
    .find(
      (d) =>
        d &&
        Math.abs(dayNumber(date) - dayNumber(d)) <= days &&
        !schedule.skipped.includes(d),
    );
}

export function detectRecurring(books, today = localDate()) {
  const personal = books[0],
    tracked = new Map(),
    groups = new Map(),
    prices = new Map();
  function track(k, s) {
    if (!tracked.has(k)) tracked.set(k, new Set());
    tracked.get(k).add(s);
  }
  for (const s of personal.schedules) {
    track(key(s), s);
    if (s.patternLabel)
      track(key({ currency: s.currency, label: s.patternLabel }), s);
  }
  const links = linksBySchedule(books);
  const lastDue = new Map();
  for (const s of personal.schedules) {
    // Group rows can block a duplicate. Only personal amounts train a hint.
    const linked = [...links.get(s.id)].sort(([a], [b]) => a.localeCompare(b));
    const rows = [];
    for (const [due, { book, entry }] of linked) {
      track(key(entry), s);
      lastDue.set(s, due);
      if (book === personal && entry.date <= today) rows.push(entry);
    }
    const latest = rows.at(-1);
    if (
      !s.paused &&
      latest &&
      latest.occurrence.due === lastDue.get(s) &&
      latest.amount > s.amount
    )
      prices.set(s, {
        type: "price",
        schedule: s,
        rows: rows.slice(-3),
        latest,
        increase: latest.amount - s.amount,
      });
  }
  for (const e of personal.entries) {
    if (e.income || e.amount <= 0 || e.date > today) continue;
    const k = key(e);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const hints = [],
    possible = new Map();
  for (const [k, history] of groups) {
    if (history.length < 3) continue;
    history.sort((a, b) => a.date.localeCompare(b.date));
    const match = detectSeries(history, today);
    if (!match) continue;
    const schedules = tracked.get(k);
    if (!schedules) {
      hints.push(match);
      continue;
    }
    if (schedules.size !== 1) continue;
    const [s] = schedules;
    const due = matchingDate(s, match);
    if (!due || due <= (lastDue.get(s) ?? "")) continue;
    // Two aliases with matching increases could be two separate purchases.
    possible.set(
      s,
      possible.has(s)
        ? null
        : {
            type: "price",
            schedule: s,
            due,
            latest: match.latest,
            rows: match.rows,
            increase: match.increase,
          },
    );
  }
  for (const [s, h] of possible) if (h) prices.set(s, h);
  return hints
    .concat([...prices.values()])
    .sort(
      (a, b) =>
        b.latest.date.localeCompare(a.latest.date) ||
        a.latest.label.localeCompare(b.latest.label),
    );
}
