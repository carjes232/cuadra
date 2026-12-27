import { group } from "./engine.js";
export function demo() {
  const g = group("Saturday in the city", [
    "Person 1",
    "Person 2",
    "Person 3",
    "Person 4",
  ]);
  g.entries = [
    { label: "Lunch", amount: 6845, payer: 1, participants: [0, 1, 2, 3] },
    { label: "Museum", amount: 3600, payer: 2, participants: [0, 1, 2] },
  ];
  return g;
}
// Synthetic statement crops overlap at the morning ride.
export const sources = [
  [
    ["08:10", "Bakery", 1250, "K1"],
    ["09:15", "Metro", 280, "M1"],
  ],
  [
    ["09:15", "Metro", 280, "M1"],
    ["16:40", "Metro", 280, "M2"],
    ["16:41", "Card fee", 35, "F1"],
    ["17:05", "Bakery refund", -400, "R1"],
    ["18:30", "POS 08", 960, "?"],
  ],
];
export function replay() {
  const queue = sources.flatMap((rows, s) =>
    rows.map(([time, label, amount, ref], i) => {
      const id = "AB"[s] + (i + 1);
      return {
        id,
        time,
        label,
        amount,
        ref,
        ...(ref === "R1" ? { refundOf: "A1" } : {}),
        payer: 0,
        participants: [0, 1, 2, 3],
      };
    }),
  );
  return queue.map((item) => checkOverlap(item, [], queue));
}

function reasonFor(ref) {
  if (ref === "M2") return "Likely second ride · different time and reference";
  if (ref === "F1") return "Separate fee · decide who shares it";
  if (ref === "R1") return "Partial refund for A1 · check the original split";
  return "New purchase";
}

// Use the source reference even if someone has corrected the description or split.
function checkOverlap(item, entries, pending) {
  if (!item.ref || item.ref === "?")
    return {
      ...item,
      needsCheck: true,
      reason: "Unclear merchant · verify or skip",
    };
  const sameRef = (other) => other.id !== item.id && other.ref === item.ref;
  const posted = entries.find(sameRef);
  const match = posted ?? pending.find(sameRef);
  if (!match)
    return { ...item, reason: reasonFor(item.ref), needsCheck: false };
  // While both copies are pending, the first one can be posted normally.
  const first = pending.find((row) => row.ref === item.ref);
  const needsCheck = !!posted || first.id !== item.id;
  return {
    ...item,
    needsCheck,
    reason:
      (needsCheck ? "Possible duplicate of " : "Also in ") +
      match.id +
      (posted ? " · already posted" : " · pending") +
      (match.time === item.time
        ? " · same reference and time"
        : " · same reference"),
  };
}

// Copy the split only when opening a draft. Posted entries are never updated implicitly.
export function reviewDraft(item, entries, pending = []) {
  if (!item.refundOf) return checkOverlap(item, entries, pending);
  const purchase = entries.find((e) => e.id === item.refundOf && e.amount > 0);
  if (!purchase)
    return {
      ...item,
      needsCheck: true,
      reason:
        "Original purchase " +
        item.refundOf +
        " is missing. Check who received the refund and who should share it.",
    };
  return {
    ...item,
    payer: purchase.payer,
    participants: [...purchase.participants],
    reason:
      "Partial refund for " +
      item.refundOf +
      ". Payer and split copied from the posted purchase. Check both before posting.",
  };
}
