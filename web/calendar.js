// Use the device calendar. UTC may already be the next day.
export function localDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function validDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

export function shiftMonth(month, delta) {
  const [year, number] = month.split("-").map(Number);
  const offset = year * 12 + number - 1 + delta;
  if (offset < 12 || offset >= 120000) return null;
  return (
    String(Math.floor(offset / 12)).padStart(4, "0") +
    "-" +
    String((offset % 12) + 1).padStart(2, "0")
  );
}
