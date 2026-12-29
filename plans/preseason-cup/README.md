# The Preseason Cup

In August there are NFL games on but no fantasy teams yet: most drafts haven't happened. The idea: every fantasy team in both leagues
is drawn a real NFL team each week of the preseason, and scores whatever that team does. The most points over three weeks takes the cup.

A plan only. Nothing on the site uses it yet.

## How it works

- **Who plays.** Every team in both leagues, all in one table. It works for up to 32 teams (there were 22 in 2026), because each week
  all 32 NFL teams play once.
- **When.** The three full preseason weeks. In 2026 those were August 13 to 15, 20 to 23 and 27 to 29. The Hall of Fame game the week
  before is a rehearsal and doesn't count.
- **The draw.** Before each week, every fantasy team gets its own NFL team. Nobody shares one, and nobody gets the same one twice.
  It's worked out from the season and the week, so it comes out the same on every screen and never changes.
- **Scoring.** Every player on that NFL team counts, by standard PPR rules for passing, rushing, receiving and lost fumbles. One set of
  rules for both leagues, so the table is fair. Managers have nothing to do.
- **Matchups.** Each week the fantasy teams are paired off in one of their stadiums, one from each league as far as the numbers
  allow. These are for show: the cup goes on total points. In the last week, first plays second, third plays fourth, and so on.
- **The cup.** Most points over the three weeks. A tie goes to the best single week.
- **Kept apart.** None of it touches records, standings, win chances or history.

## Tried on the 2026 preseason

All 49 games had full box scores. Scoring every NFL team by the rules above:

| Week | Lowest | Typical | Highest |
|---|---|---|---|
| Aug 13 to 15 | 35 | 66 | 119 |
| Aug 20 to 23 | 18 | 68 | 108 |
| Aug 27 to 29 | 25 | 70 | 122 |

Then 4,000 pretend cups, with 22 teams and random draws:

- The winner had about 288 points, usually about 14 ahead of second.
- Whoever led after two weeks won only 38% of the time.
- The winner was in the top six after two weeks 89% of the time.
- A team's first week said almost nothing about its second (correlation 0.04), so no draw is a lucky one.

So it stays open until the last week, and it's nearly all luck. That suits a warm-up.

## What the desk shows

- **The draw**, before each week: each team's stadium with the NFL team it got.
- **The table**, with who's still to play, and each week's matchups in the stadiums.
- **Live games**: scores from the real games, and a team's own touchdown celebration when its NFL team scores.
- **Names to know**: rookies and backups having a big week, for the draft.
- **Draft countdown**, for each league until it drafts.
- **How your new players looked**, once a league has drafted.
- **The final and the trophy**: a small one, clearly not the championship's.

The stadiums use their late summer look. The noise stays low: full celebrations only in the last week.

## Building it

Most of it is there already. Bowl season (`docs/desk-bowl.js`) scores real games in the browser from ESPN's public box scores, with the
poller off. The cup is the same thing with `seasontype=1`, a draw and one table.

1. A scorer and the draw, with a test setting (`?preseason=2026`) that plays last August back.
2. The screens and the desk's August running order.
3. Celebrations and matchups in the stadiums.
4. The cup, and the last night.

One part needs more: the poller stops outside the regular season, so rosters picked in the draft wouldn't be read until week 1. "How your new
players looked" needs it to read rosters once a day after each draft.

## Before it can start

- Next season's teams have to be final, with their names and stadiums. The draw is made from that list.
- The NFL has to publish its preseason dates. If there are only two full weeks, the cup is two weeks.
- Build it in June or July, and rehearse on the 2026 games.

## To decide

1. Does the winner get anything besides the trophy? (Suggestion: a small badge by their name until week 1.)
2. Is there also a prize for the better league, by average points per team? (Suggestion: yes, just for bragging.)
3. When does each league draft?
