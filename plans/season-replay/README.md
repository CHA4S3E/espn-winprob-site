# The offseason: play the season back

After the Super Bowl there is nothing new until September. The idea: the News Desk plays the season again, week by week, as if it
were happening: touchdowns, lead changes, celebrations, finals, each week's recap, and the stadiums dressed for that week.

Nothing on the page uses this yet. This is what's ready and what's left to decide.

## What there is to play back

| | 2026 | 2024 and 2025 |
|---|---|---|
| Scores and win chances, minute by minute | every week, saved as it happened (`snapshots`) | not saved |
| Touchdowns, with the player and the minute | weeks 12 on saved live; the rest rebuilt (below) | could be rebuilt |
| Lineups and final points | every week | every week |

`docs/replay/2026.json` has every touchdown by one of our starters in weeks 1 to 16. `scripts/replay-events.mjs` makes it from the
NFL's play-by-play. Checked two ways:

- against the box scores, about 99% of touchdowns match, week by week;
- against weeks 12 to 16, which were recorded live, it finds all but a few, at the minute they happened (the live feed saw them
  about two minutes later).

Add week 17 once it's final: `node scripts/replay-events.mjs 2026 17`.

## How it would work

- A pretend clock for the page, set to a moment in the season and running a little fast. Everything on the desk already asks what
  time it is, so it all follows: the sky, "2h ago", kickoffs, how long a story has been up.
- The data layer hands out only what had been saved by that moment, and the touchdowns as they come due.
- NFL games by the pretend clock: not started, on, or final, from that week's schedule.
- Players' points partway through a game aren't saved. They'd be worked out from the same play-by-play and set to finish on the real total.
- The decorations already go by football week (`week-plan.js`), and so does the weather in flashbacks.

## Pace

About 29 weeks from the Super Bowl (mid February) to kickoff. One season week every three or four days is about two months, so there's
room to go round again, or to play another season.

## To decide

1. Only what really happened, or a "what if" week now and then?
2. All day long, or a nightly game night with the usual show around it? (Game night is the suggestion.)
3. Whether to rebuild 2024 and 2025 as well. There'd be no real win-chance line for those: it would be worked out.
