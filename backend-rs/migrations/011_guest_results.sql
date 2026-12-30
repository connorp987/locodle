-- Anonymous totals of guest wins, one row per puzzle, for the archive's
-- average guesses. Nothing about individual guests is stored.
CREATE TABLE IF NOT EXISTS guest_results (
    game_date DATE PRIMARY KEY,
    wins INTEGER NOT NULL DEFAULT 0,
    guesses INTEGER NOT NULL DEFAULT 0
);
