# ⚽ Football Team Balancer

[![CI](https://github.com/yonatandudai/football-balancer/actions/workflows/ci.yml/badge.svg)](https://github.com/yonatandudai/football-balancer/actions/workflows/ci.yml)

A full-stack web app for a weekly football group. It splits whoever showed up
into **3 fair teams**, based on ratings the players give each other
anonymously. The result goes straight to the group's WhatsApp.

> **Live app:** https://football-balancer-mauve.vercel.app

<p>
  <img src="docs/screenshots/teams.png" alt="Admin view: balanced teams with totals 16.58 / 16.57 / 16.57 and a WhatsApp export (players see the same teams without ratings or totals)" width="560">
  &nbsp;
  <img src="docs/screenshots/rate-mobile.png" alt="Rating other players 1–5 on a phone" width="230">
</p>

## Why

Picking teams by hand every week is slow and ends in arguments ("their team is
stacked"). The group already rates each player as the average of everyone's
opinion, but those ratings lived outside the app and had to be typed in again
every week. This app keeps the roster and ratings in one place, lets players
update ratings themselves, and makes the split automatic and as fair as
possible.

## Features

- **Fair teams in one tap.** Tick who showed up tonight (add one-off guests if
  needed — a guest can come as someone's plus-one and play on their team), and
  get teams whose rating totals are as close as possible. Team sizes differ by
  at most one.
- **Paste the WhatsApp list.** Paste the group's sign-up list and the right
  players are ticked: "גיא ל" finds "גיא לוריא", "מיני" finds "רום מיני",
  "עמרי" finds "עומרי", "+1" or "חבר של…" adds a plus-one guest, and the
  waiting list ("ממתינים") is left out. Unclear names are resolved in one tap
  and remembered as nicknames for next time. Any guest can be paired with a
  player to play on the same team.
- **Any team sport.** Football, basketball, volleyball or other; 2–4 teams per
  game; bib colour sets; a default kick-off time and venue for the WhatsApp
  message, which can be changed for a single game.
- **Installable (PWA).** Add to the home screen on Android or iPhone, opens
  full-screen like an app, and still opens with no connection. No app store.
- **Explains itself.** A short "how it works" for new visitors (different for
  admins and players) and a first-steps checklist for a new admin.
- **Anonymous peer ratings.** Each player rates the others 1–5. Nobody sees who
  voted what, and only the admin sees the averages. Players just pick who
  showed up; teams come back in random order with no ratings attached.
- **No passwords.** One link goes to the WhatsApp group. Each player picks their
  name once and gets a private personal link.
- **Imports the existing ratings.** Paste the current ratings and they act as a
  starting point that new votes gradually refine.
- **Team rules.** The admin can say who must play together (friends who carpool)
  or apart (the two best players). Rules apply only to whoever showed up, and
  the admin sees how much balance they cost.
- **Optional variety.** By default the same players always get the most
  balanced split. The admin can switch to "balanced with variety": a different
  split each time, never more than a chosen margin (e.g. 0.10) from the best.
- **Admin tools.** Add or import players, edit starting ratings, deactivate
  people who left, and undo a name someone claimed by mistake.
- **Quick mode.** Balance a one-off game with no group and nothing saved.
- Hebrew, right-to-left, built for phones.

## How it works

### Balancing
Splitting players into equal-size teams with equal totals is a variant of the
**number partitioning problem**, which is NP-hard. The app solves it in three
stages:

1. **Greedy:** strongest player first, always to the currently weakest team.
2. **Local search:** swap players between teams while it improves the balance.
3. **Exact search (branch & bound):** proves the best possible split, with
   pruning that makes it fast in practice. With rules, players who must be
   together are merged into one block first, and "apart" becomes a check while
   searching.

Benchmarked on 300 random rosters per format
([full results](docs/benchmarks.md)):

| 21 players (7×7) | Greedy | + Swaps | Exact |
|---|---|---|---|
| Average gap between strongest and weakest team | 0.44 | 0.03 | **0.01** (proven optimal) |
| Average time | 0.01 ms | 0.05 ms | 6 ms |

The design, the optimization steps (687 ms → 6 ms) and the trade-offs are in
[docs/balancing-algorithm.md](docs/balancing-algorithm.md).

### Ratings
`rating = (imported rating × 5 + sum of votes) / (5 + number of votes)`

The imported rating counts as 5 votes, so one early vote can't swing it, while
the group's opinion takes over as votes accumulate.

### Architecture

```mermaid
flowchart LR
  B["Browser (React)<br/>screens + balancing"] -- "JSON over HTTPS" --> F["API (Hono)<br/>Vercel serverless"]
  F -- SQL --> D[("PostgreSQL (Neon)<br/>groups · players · votes")]
```

- Balancing runs on the server, so ratings never reach a non-admin's browser.
- Data rules live in the database itself. For example, a vote can't link
  players from different groups, and nobody can rate themselves.
- Links act as keys. Only hashes of the secret tokens are stored, and the
  tokens never appear in server logs.

More detail, including the data model and trade-offs, is in
[docs/architecture.md](docs/architecture.md).

## Tech stack

**Frontend:** React 18, Vite · **Backend:** Node.js, Hono, Vercel serverless functions · **Database:** PostgreSQL (Neon in production, PGlite locally) · **Testing:** Vitest, fast-check

## Running locally

Requires Node.js 20+. No accounts or database setup needed.

```bash
npm install
npm run dev        # app + API + embedded Postgres at http://localhost:5173
```

Local data is saved in `.data/` and kept between runs.

```bash
npm test           # unit, property-based and API tests
npm run bench      # balancing benchmark
npm run build      # production build
```

## Testing

- **Balancing:** property-based tests on random rosters check that every
  player is placed exactly once, team sizes differ by at most 1, and each stage
  is never worse than the one before. The exact solver is checked against a
  brute-force search.
- **Rules:** the together/apart solver is checked against a brute-force search
  that tries every split, including cases where the rules are impossible.
- **API:** 37 tests run against a real Postgres instance (in memory). They cover
  permissions, rating and vote privacy, team making with rules, isolation between groups, claiming names, the
  database's own rules, and the rating formula.

## Project structure

```
src/            React app, balancing algorithm, rating formula
  pages/        home, quick mode, group page (teams / rate / manage tabs)
server/         API routes, database schema, database adapters
api/            Vercel serverless entry point
scripts/        benchmark, production database setup
docs/           architecture, algorithm notes, benchmark results
```

## Roadmap

- [x] Deploy: Vercel (Frankfurt) + Neon Postgres (Frankfurt), schema migrated on every deploy
- [ ] Roll out to the group
- [x] CI: tests + build on every push and pull request (GitHub Actions); the
  Vercel build runs the tests too, so a failing test never reaches production
- [ ] Match stats: scorers, assists, leaderboard
