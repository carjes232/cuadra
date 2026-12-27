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
  const seen = new Map();
  return sources.flatMap((rows, s) =>
    rows.map(([time, label, amount, ref], i) => {
      const id = "AB"[s] + (i + 1);
      let reason = "New purchase";
      const duplicate = seen.get(ref);
      if (duplicate)
        reason =
          "Possible duplicate of " +
          duplicate.id +
          (duplicate.time === time
            ? " · same reference and time"
            : " · same reference");
      else if (ref === "M2")
        reason = "Likely second ride · different time and reference";
      else if (ref === "F1") reason = "Separate fee · decide who shares it";
      else if (ref === "R1")
        reason = "Partial refund for A1 · check the original split";
      else if (ref === "?") reason = "Unclear merchant · verify or skip";
      if (ref !== "?") seen.set(ref, { id, time });
      return {
        id,
        time,
        label,
        amount,
        ref,
        reason,
        ...(ref === "R1" ? { refundOf: "A1" } : {}),
        ...(duplicate || ref === "?" ? { needsCheck: true } : {}),
        payer: 0,
        participants: [0, 1, 2, 3],
      };
    }),
  );
}

// Copy the split only when opening a draft. Posted entries are never updated implicitly.
export function reviewDraft(item, entries) {
  if (!item.refundOf) return { ...item };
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
