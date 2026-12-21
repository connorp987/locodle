export function getEasternDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Game dates arrive as "YYYY-MM-DD" or "YYYY-MM-DDT00:00:00.000Z". Use the
// calendar date as-is: parsing it as UTC midnight shows the previous day
// anywhere west of UTC.
export function formatDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(dateStr);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Human-friendly label for a YYYY-MM-DD string. Parses as local (no UTC
// shift) and flags the current Eastern day as "Today".
export function formatDisplayDate(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const label = new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return dateStr === getEasternDateString() ? `Today · ${label}` : label;
}

// YYYY-MM-DD moved by a number of calendar days.
export function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// When the puzzle after `dateStr` unlocks: midnight Eastern, which is 04:00
// or 05:00 UTC depending on daylight saving.
export function getNextPuzzleTime(dateStr) {
  const next = shiftDate(dateStr, 1);
  const edt = new Date(`${next}T04:00:00Z`);
  return getEasternDateString(edt) === next
    ? edt
    : new Date(`${next}T05:00:00Z`);
}
