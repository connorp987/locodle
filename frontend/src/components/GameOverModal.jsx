import { useState } from "react";
import { X, Share2, Check, Flame } from "lucide-react";
import { getTemperatureLabel } from "../utils/gameUtils";
import {
  formatDisplayDate,
  getEasternDateString,
  shiftDate,
} from "../utils/dateUtils";
import { PlacePhoto, PlaceSummary } from "./PlaceInfo";
import DiscordIcon from "./DiscordIcon";
import NextPuzzle from "./NextPuzzle";
import AdSlot from "./AdSlot";

const GameOverModal = ({
  gameWon,
  answer,
  guesses,
  isDiscord,
  currentDate,
  streak,
  unplayedDate,
  onPlayDate,
  onShare,
  onSignIn,
  onShareAndExit,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    setCopied((await onShare()) === "copied");
  };

  const isYesterday = unplayedDate === shiftDate(getEasternDateString(), -1);

  const guessWord = guesses.length === 1 ? "guess" : "guesses";

  return (
    <div
      className="fixed inset-0 z-[3000] flex items-center justify-center px-4 bg-ink/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-labelledby="result-title"
        className="relative w-full max-w-sm max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close results"
          className="absolute top-3 right-3 z-10 p-2 text-ink-faint hover:text-ink bg-white/80 hover:bg-white rounded-full transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <PlacePhoto info={answer?.info} isDiscord={isDiscord} />

        <div className={`px-6 pb-6 ${answer?.info?.image ? "pt-5" : "pt-8"}`}>
          <p
            className={`text-sm font-semibold ${
              gameWon ? "text-heat-found" : "text-heat-fire"
            }`}
          >
            {gameWon
              ? `Found in ${guesses.length} ${guessWord}`
              : "Not this time. The answer was"}
          </p>
          <h2
            id="result-title"
            className="mt-1 text-3xl font-extrabold tracking-tight text-ink leading-tight"
          >
            {answer?.name}
          </h2>
          <p className="text-ink-soft">{answer?.country}</p>

          <PlaceSummary info={answer?.info} />

          {/* One square per guess, colored by how close it was */}
          {guesses.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1">
              {guesses.map((guess, index) => {
                const temperature = getTemperatureLabel(guess.distance);
                return (
                  <span
                    key={index}
                    title={`Guess ${index + 1}: ${temperature.text}`}
                    className="w-5 h-5 rounded"
                    style={{ backgroundColor: temperature.hex }}
                  />
                );
              })}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <NextPuzzle currentDate={currentDate} onPlayDate={onPlayDate} />
            {streak > 0 && (
              <p className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
                <Flame className="w-4 h-4 text-heat-hot" />
                {streak}-day streak
              </p>
            )}
          </div>

          {isDiscord ? (
            <button
              onClick={onShareAndExit}
              className="mt-4 w-full h-12 bg-ink hover:bg-ink-soft text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-5 h-5" />
              Share results and exit
            </button>
          ) : (
            <button
              onClick={handleShare}
              className="mt-4 w-full h-12 bg-ink hover:bg-ink-soft text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              {copied ? (
                <Check className="w-5 h-5" />
              ) : (
                <Share2 className="w-5 h-5" />
              )}
              <span aria-live="polite">
                {copied ? "Copied to clipboard" : "Share result"}
              </span>
            </button>
          )}

          {unplayedDate && (
            <button
              onClick={() => onPlayDate(unplayedDate)}
              className="mt-2 w-full h-12 bg-slate-100 hover:bg-slate-200 text-ink font-semibold rounded-xl transition-colors"
            >
              {isYesterday
                ? "Play yesterday's puzzle"
                : `Play ${formatDisplayDate(unplayedDate)}`}
            </button>
          )}

          {onSignIn && (
            <button
              onClick={onSignIn}
              className="mt-4 w-full flex items-center justify-center gap-2 text-sm text-ink-soft hover:text-ink hover:underline"
            >
              <DiscordIcon className="w-4 h-4 flex-shrink-0 text-[#5865F2]" />
              Sign in to save stats from your next game
            </button>
          )}

          {!isDiscord && (
            <p className="mt-4 text-center text-xs text-ink-faint">
              <a href="/privacy.html" className="hover:text-ink hover:underline">
                Privacy policy
              </a>
            </p>
          )}

          {!isDiscord && <AdSlot />}
        </div>
      </div>
    </div>
  );
};

export default GameOverModal;
