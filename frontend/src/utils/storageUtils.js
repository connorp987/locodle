import { shiftDate } from "./dateUtils";

// Saved game for a puzzle date, or null (also if the entry is corrupt).
function loadGame(date) {
  try {
    return JSON.parse(localStorage.getItem(`locodle-state-${date}`));
  } catch {
    return null;
  }
}

const isWon = (date) => Boolean(loadGame(date)?.won);

// Puzzles in a row found on this device, ending today (or yesterday, if
// today's isn't done yet). Like the server's streak for signed-in players,
// catching up on a missed day counts.
export function getLocalStreak(today) {
  let date = isWon(today) ? today : shiftDate(today, -1);
  let streak = 0;
  while (isWon(date)) {
    streak += 1;
    date = shiftDate(date, -1);
  }
  return streak;
}

// Most recent puzzle not finished on this device, other than `currentDate`.
export function getNextUnplayedDate(dates, currentDate, today) {
  return (
    dates
      .filter((d) => d && d <= today && d !== currentDate && !isWon(d))
      .sort()
      .pop() || null
  );
}

export function hasPlayedBefore() {
  return Object.keys(localStorage).some((k) => k.startsWith("locodle-state-"));
}

// Records that a game started today. Returns the days since the last one
// (1 = came back the next day), or null for a first game.
export function recordPlayDay(today) {
  const last = localStorage.getItem("locodle-last-played");
  localStorage.setItem("locodle-last-played", today);
  if (!last) return null;
  return Math.round((Date.parse(today) - Date.parse(last)) / 86400000);
}

// Random analytics ID for this device; not linked to the Discord account.
export function getAnalyticsId() {
  let id = localStorage.getItem("locodle-analytics-id");
  if (!id) {
    id = `${Math.floor(Math.random() * 2 ** 31)}.${Math.floor(Date.now() / 1000)}`;
    localStorage.setItem("locodle-analytics-id", id);
  }
  return id;
}
