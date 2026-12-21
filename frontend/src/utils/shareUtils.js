import { getTemperatureLabel } from "./gameUtils";

const MAX_SQUARES = 20;

// Spoiler-free result: one square per guess, no place name.
export function buildShareText(guesses, dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const squares = guesses.map((g) => getTemperatureLabel(g.distance).emoji);
  // Guesses are unlimited; keep the end of a long game
  const shown =
    squares.length > MAX_SQUARES
      ? `…${squares.slice(-MAX_SQUARES).join("")}`
      : squares.join("");
  const count = `${guesses.length} ${guesses.length === 1 ? "guess" : "guesses"}`;
  return `Locodle ${day}: found in ${count} 🌍\n${shown}\nhttps://locodle.com`;
}

// Share sheet on touch devices, clipboard elsewhere.
// Resolves to "shared", "copied", "cancelled" or "failed".
export async function shareText(text) {
  if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (e) {
      if (e.name === "AbortError") return "cancelled";
      // Otherwise fall back to the clipboard
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch (e) {
    console.error("Failed to copy result:", e);
    return "failed";
  }
}
