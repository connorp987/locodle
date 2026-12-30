//! `/archive`: every past puzzle on one server-rendered page, with a link to
//! play it, its answer behind a toggle, and how players did. Today's puzzle is
//! left out. Styles are in the frontend's `public/content.css`.

use std::fmt::Write;

use axum::{
    extract::State,
    http::{StatusCode, header},
    response::{Html, IntoResponse, Response},
};
use chrono::NaiveDate;
use sqlx::Row;

use crate::{AppState, util::eastern_date_string};

/// Averages are only shown for puzzles at least this many players solved, so
/// they say something and don't point to one person (see privacy.html).
const MIN_PLAYERS: i64 = 3;

struct Puzzle {
    date: NaiveDate,
    name: String,
    country: String,
    players: i64,
    avg_guesses: Option<f64>,
}

impl Puzzle {
    fn average(&self) -> Option<f64> {
        self.avg_guesses.filter(|_| self.players >= MIN_PLAYERS)
    }
}

pub async fn page(State(app): State<AppState>) -> Response {
    match load(&app).await {
        Ok(puzzles) => {
            ([(header::CACHE_CONTROL, "public, max-age=600")], Html(render(&puzzles))).into_response()
        }
        Err(e) => {
            tracing::error!("archive: {e}");
            (StatusCode::INTERNAL_SERVER_ERROR, "The archive is unavailable right now").into_response()
        }
    }
}

async fn load(app: &AppState) -> Result<Vec<Puzzle>, sqlx::Error> {
    sqlx::query(
        "SELECT l.game_date, l.name, l.country, \
                COUNT(r.user_id) + COALESCE(g.wins, 0) AS players, \
                (COALESCE(SUM(r.guesses_count), 0) + COALESCE(g.guesses, 0))::float8 \
                    / NULLIF(COUNT(r.user_id) + COALESCE(g.wins, 0), 0) AS avg_guesses \
         FROM locations l LEFT JOIN daily_results r ON r.date = l.game_date AND r.won = true \
         LEFT JOIN guest_results g ON g.game_date = l.game_date \
         WHERE l.is_daily_challenge = true AND l.is_active = true AND l.game_date < $1::date \
         GROUP BY l.id, l.game_date, l.name, l.country, g.wins, g.guesses ORDER BY l.game_date DESC",
    )
    .bind(eastern_date_string())
    .fetch_all(&app.db)
    .await?
    .iter()
    .map(|r| {
        Ok(Puzzle {
            date: r.try_get("game_date")?,
            name: r.try_get("name")?,
            country: r.try_get("country")?,
            players: r.try_get("players")?,
            avg_guesses: r.try_get("avg_guesses")?,
        })
    })
    .collect()
}

fn escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn play_link(date: NaiveDate) -> String {
    format!("<a href=\"/?date={date}\">{}</a>", date.format("%b %-d, %Y"))
}

fn render(puzzles: &[Puzzle]) -> String {
    let mut months = String::new();
    for (i, month) in puzzles.chunk_by(|a, b| a.date.format("%Y%m").to_string() == b.date.format("%Y%m").to_string()).enumerate() {
        // A column of nothing but dashes looks broken
        let has_averages = month.iter().any(|p| p.average().is_some());
        let _ = write!(
            months,
            "<details class=\"month\"{}><summary>{}</summary><div class=\"scroll\"><table>\
             <tr><th>Play</th><th>Answer</th>{}</tr>",
            if i == 0 { " open" } else { "" },
            month[0].date.format("%B %Y"),
            if has_averages { "<th>Average guesses</th>" } else { "" },
        );
        for p in month {
            let average = match p.average() {
                Some(a) => format!("<td>{a:.1}</td>"),
                None if has_averages => "<td>&ndash;</td>".into(),
                None => String::new(),
            };
            let _ = write!(
                months,
                "<tr><td>{}</td><td><details><summary>Show</summary>{}, {}</details></td>{average}</tr>",
                play_link(p.date),
                escape(&p.name),
                escape(&p.country),
            );
        }
        months.push_str("</table></div></details>\n");
    }

    // Dates only, so the lists don't give answers away
    let mut ranked: Vec<(&Puzzle, f64)> =
        puzzles.iter().filter_map(|p| Some((p, p.average()?))).collect();
    ranked.sort_by(|a, b| a.1.total_cmp(&b.1));
    let list = |items: &mut dyn Iterator<Item = &(&Puzzle, f64)>| -> String {
        items
            .map(|(p, a)| format!("<li>{}: {a:.1} guesses on average</li>", play_link(p.date)))
            .collect()
    };
    let extremes = if ranked.len() >= 10 {
        format!(
            "<h2>The hardest puzzles so far</h2>\n<p>These took players the most guesses. \
             The answers are in the list below if you give up.</p>\n<ol>{}</ol>\n\
             <h2>The easiest</h2>\n<p>Good ones to start with.</p>\n<ol>{}</ol>",
            list(&mut ranked.iter().rev().take(5)),
            list(&mut ranked.iter().take(5)),
        )
    } else {
        String::new()
    };

    include_str!("archive.html")
        .replace("{{count}}", &puzzles.len().to_string())
        .replace("{{extremes}}", &extremes)
        .replace("{{months}}", &months)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn puzzle(day: u32, name: &str, players: i64, avg: f64) -> Puzzle {
        Puzzle {
            date: NaiveDate::from_ymd_opt(2026, if day > 20 { 11 } else { 12 }, day).unwrap(),
            name: name.into(),
            country: "X".into(),
            players,
            avg_guesses: Some(avg),
        }
    }

    #[test]
    fn renders_months_and_hides_small_samples() {
        let html = render(&[puzzle(2, "A <b> & c", 3, 4.25), puzzle(1, "B", 2, 9.9), puzzle(30, "C", 5, 6.0)]);
        assert!(html.contains("A &lt;b&gt; &amp; c, X"));
        assert!(html.contains("<summary>December 2026</summary>") && html.contains("<summary>November 2026</summary>"));
        assert!(html.contains("/?date=2026-12-02"));
        assert!(html.contains("<td>6.0</td>"));
        assert!(!html.contains("9.9"), "too few players to show");
        assert!(html.contains("<td>&ndash;</td>"), "gap in a month with averages");
        let without = render(&[puzzle(1, "B", 2, 9.9)]);
        assert!(!without.contains("<th>Average guesses</th>") && !without.contains("&ndash;"));
        assert!(!html.contains("hardest puzzles"), "too few puzzles to rank");
        assert!(!html.contains("{{"));
    }

    #[test]
    fn ranks_without_naming_answers() {
        let puzzles: Vec<_> = (1..=12).map(|d| puzzle(d, "Secret", 3, f64::from(d))).collect();
        let html = render(&puzzles);
        let lists = &html[html.find("hardest puzzles").unwrap()..html.find("class=\"month\"").unwrap()];
        assert!(lists.contains("12.0 guesses") && lists.contains("1.0 guesses"));
        assert!(!lists.contains("Secret"));
    }
}
