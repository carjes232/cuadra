// Small synthetic exercise, separate from the classifier's training histories.
// Expected null means the safest answer is to offer no schedule.
import { detectRecurring } from "../web/detection.js";
const monthly = ["2026-01-16", "2026-02-16", "2026-03-16"];
const weekly = ["2026-03-02", "2026-03-09", "2026-03-16"];
const tests = [
  ["subscription", "Neighborhood gym", monthly],
  ["subscription", "Suscripción de audio", monthly],
  ["subscription", "Streaming familiar", monthly, [790, 790, 890]],
  ["subscription", "Online reading membership", monthly],
  ["subscription", "Photo storage plus", monthly],
  ["subscription", "Clases de guitarra", monthly],
  ["subscription", "Boletín premium", weekly],
  ["subscription", "Monthly metro pass", monthly],
  ["bill", "Monthly apartment rent", monthly],
  ["bill", "Servicio de internet", monthly, [2100, 2100, 2400]],
  [
    "bill",
    "Factura de energía",
    ["2026-01-17", "2026-02-15", "2026-03-16"],
    [2200, 2600, 2250],
  ],
  ["bill", "Home electricity", monthly, [4000, 3750, 4350]],
  ["bill", "School tuition", monthly],
  ["bill", "Seguro del coche", ["2024-01-01", "2025-01-01", "2026-01-01"]],
  ["bill", "Window cleaning", ["2025-07-31", "2025-10-31", "2026-01-31"]],
  ["bill", "Childcare center", ["2026-02-16", "2026-03-02", "2026-03-16"]],
  [null, "Metro ticket", weekly],
  [null, "Downtown taxi", monthly],
  [null, "Tienda de barrio", weekly],
  [null, "Market fruit", weekly, [900, 1500, 1100]],
  [null, "Sunday brunch", weekly],
  [null, "Café con leche", weekly],
  [null, "Bus fare", monthly],
  [null, "Lunch takeaway", weekly],
  [null, "Parking downtown", weekly],
  [null, "Trip transfer", monthly],
  [null, "Movie streaming", ["2026-03-10", "2026-03-11", "2026-03-12"]],
  [null, "Fitness center", ["2026-02-01", "2026-03-01"]],
  [null, "Cloud backup", ["2026-02-10", "2026-02-10", "2026-03-10"]],
  [null, "Hotel pool", ["2026-01-01", "2026-02-13", "2026-03-01"]],
  [null, "Book club", monthly, [50, 900, 2100]],
  [null, "Water bill", ["2026-01-16", "2026-02-16", "2026-04-16"]],
];
const counts = {
  correctKind: 0,
  differentKind: 0,
  missed: 0,
  declined: 0,
  falseAlarm: 0,
};
for (const [expected, label, dates, amounts] of tests) {
  const entries = dates.map((date, i) => ({
    label,
    date,
    amount: amounts?.[i] ?? 1200,
    currency: "USD",
  }));
  const actual =
    detectRecurring([{ entries, schedules: [] }], "2026-03-25")[0]?.kind ??
    null;
  if (actual === expected) counts[actual ? "correctKind" : "declined"]++;
  else {
    counts[!expected ? "falseAlarm" : actual ? "differentKind" : "missed"]++;
    console.log({ label, expected, actual });
  }
}
console.log(counts);
