import { parseImport } from "./imports.js";

// Rebuild only the observations that the import validator accepts. No files,
// file names, raw OCR, payer, split, rate, duplicate or approval decisions.
function text(value, max = 120) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw Error("Invalid draft field");
  return value;
}
function line(row) {
  return {
    label: row.status === "total" ? "Total" : row.label,
    amountText: row.amountText,
    cents: row.amount,
    status: row.status,
    time: row.time,
    ref: row.ref,
  };
}
export function syncDrafts(queue) {
  if (queue === null) return null;
  if (!Array.isArray(queue) || queue.length > 100) throw Error("Invalid inbox");
  return queue.map((d) => {
    const receipt = d.kind === "receipt";
    const rows = receipt ? [...d.items, ...(d.zeroItems ?? []), d] : [d];
    const doc = {
      id: "Draft",
      kind: d.kind,
      merchant: receipt ? d.label || null : null,
      dateText: d.dateText,
      date: d.date,
      currency: d.currency,
      rows: rows.map(line),
    };
    const [out] = parseImport(
      JSON.stringify({ version: 1, documents: [doc] }),
      d.scope,
    );
    out.via = "Account inbox";
    out.checkOriginal = !!(d.file || d.checkOriginal);
    for (const key of ["skippedLines", "chosenCurrency", "dismissed"])
      if (d[key] === true) out[key] = true;
    if (d.corrections) {
      const edits = (out.corrections = {});
      for (const key of [
        "description",
        "source-ref",
        "transaction-date",
        "total",
        "category",
        "currency",
      ])
        if (Object.hasOwn(d.corrections, key))
          edits[key] = text(d.corrections[key]);
      if (receipt && d.corrections.lines) {
        if (
          !Array.isArray(d.corrections.lines) ||
          d.corrections.lines.length > 50
        )
          throw Error("Invalid items");
        edits.lines = d.corrections.lines.map((i) => ({
          label: text(i.label),
          amount: text(i.amount, 48),
        }));
      }
    }
    return out;
  });
}
