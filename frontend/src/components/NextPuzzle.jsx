import { useEffect, useState } from "react";
import { getEasternDateString, getNextPuzzleTime } from "../utils/dateUtils";

const pad = (n) => String(n).padStart(2, "0");

// Countdown to the next daily puzzle. If a new day starts while the page is
// open (or a past day is showing), offers today's puzzle instead.
const NextPuzzle = ({ currentDate, onPlayDate }) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const today = getEasternDateString(new Date(now));
  if (currentDate < today) {
    return (
      <button
        onClick={() => onPlayDate(today)}
        className="text-sm font-semibold text-primary-600 hover:underline"
      >
        Go to today&apos;s puzzle
      </button>
    );
  }

  const seconds = Math.max(
    0,
    Math.floor((getNextPuzzleTime(today).getTime() - now) / 1000)
  );
  return (
    <p className="text-sm text-ink-soft">
      Next puzzle in{" "}
      <span className="font-semibold text-ink tabular-nums">
        {pad(Math.floor(seconds / 3600))}:{pad(Math.floor(seconds / 60) % 60)}:
        {pad(seconds % 60)}
      </span>
    </p>
  );
};

export default NextPuzzle;
