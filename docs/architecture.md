# Architecture

```mermaid
flowchart LR
  subgraph Phone["Player's phone (React SPA)"]
    UI[Teams / Rate / Manage tabs]
    LS[(localStorage<br/>admin + player tokens)]
  end

  subgraph Vercel
    CDN[Static hosting<br/>index.html + assets]
    FN[Serverless function<br/>api/index.js → Hono app]
    BAL[balance.js<br/>greedy → swaps → B&B]
  end

  DB[(Neon Postgres<br/>groups · players · votes)]

  UI -- "GET /g/:slug" --> CDN
  UI -- "JSON + X-Admin-Token / X-Player-Token" --> FN
  FN -- "SQL over HTTPS<br/>(1 statement per request)" --> DB
  UI <--> LS
  FN --> BAL
```

- **Group teams are balanced on the server** (`POST /groups/:slug/teams`).
  Ratings are only ever sent to the admin; players send the ids of who showed
  up and get back names, with no ratings or team totals. The first version
  balanced in the browser, which meant every player's browser received every
  rating: hidden in the UI, but one look at devtools away. Moving it costs
  ~6 ms of server CPU per request.
- **Plus-ones are one-off rules.** A guest can be sent with `with: <playerId>`
  (a player picked tonight); the server adds that pair to the saved "together"
  rules for this request only. It goes through the same solver, so a plus-one
  of someone in a saved rule simply joins that block. Nothing is stored.
- Teams come back in **random order** (team order and player order inside each
  team). Every stage of the algorithm builds teams strongest-first, so the raw
  order would hint at who is rated higher.
- **Quick mode** (no group, ratings typed by the user) still balances in the
  browser, since there's nothing to hide.
- **PWA instead of a native app.** The whole flow starts from a WhatsApp link,
  and identity *is* a link, so a store app would add an install step and
  deep-link plumbing for little gain. A manifest + service worker
  (`public/sw.js`) make it installable and let it open offline:
  - `/api` is never cached (ratings must be fresh and per-user)
  - HTML is network-first, with the cache only as an offline fallback, so
    deploys show up immediately
  - hashed `/assets` are cache-first, since a hashed URL never changes
  - iPhone gives an installed web app storage separate from Safari, so the
    capability tokens don't carry over. A "paste your link" box identifies the
    device once (also handy on a new phone).
- **Locally**, the same Hono app is mounted inside the Vite dev server and
  backed by PGlite (Postgres compiled to WASM), so `npm run dev` runs the full
  stack with no accounts. Tests use the same in-memory database.

## Data model

```mermaid
erDiagram
  groups ||--o{ players : has
  players ||--o{ votes : "casts (rater)"
  players ||--o{ votes : "receives (ratee)"
  groups {
    uuid id PK
    text slug UK "in the shared link"
    text admin_token_hash
    smallint baseline_weight "default 5"
    smallint variety_units "0 = most balanced; else margin ×100"
    text sport "football | basketball | volleyball | other"
    smallint num_teams "2–4, default 3"
    text place "venue for WhatsApp, nullable"
    text game_time "HH:MM, default 20:00"
    text colors "bib colour set key"
  }
  players {
    uuid id PK
    uuid group_id FK
    text name "unique per group, case-insensitive"
    smallint baseline_units "imported rating ×100, nullable"
    text claim_token_hash UK "null until claimed"
    bool active
  }
  votes {
    uuid group_id FK "composite FKs → same group"
    uuid rater_id PK
    uuid ratee_id PK
    smallint rating "1–5, rater ≠ ratee"
  }
  groups ||--o{ rules : has
  rules ||--|{ rule_players : names
  players ||--o{ rule_players : "appears in"
  rules {
    uuid id PK
    uuid group_id FK
    text kind "together | apart"
  }
  rule_players {
    uuid rule_id PK
    uuid player_id PK
    uuid group_id FK "composite FKs → same group"
  }
```

**Team rules** (admin-only): "together" or "apart" sets of players. They apply
to every team request, including non-admins', but only the admin can see them,
along with how much balance they cost. See
[balancing-algorithm.md](balancing-algorithm.md#rules-together--apart-constrainedassign).

**Rating** = (baseline × 5 + sum of votes) / (5 + number of votes). The
imported rating acts as 5 virtual votes, a Bayesian-style prior. A single early
vote can't swing it, but peer opinion dominates after about 20 votes. A player
with no baseline gets the plain mean, or 3 if they have no votes.

## Identity & auth: capability URLs

| Link | Grants | Stored server-side as |
|---|---|---|
| `/g/<slug>` (sent to the WhatsApp group) | view names, make teams, claim an unclaimed name | slug (48 random bits) |
| `/g/<slug>#admin=<token>` | see ratings, manage roster, reset claims | SHA-256 of 192-bit token |
| `/g/<slug>#me=<token>` (personal) | rate others as that player | SHA-256 of 192-bit token |

- Tokens live in the URL **fragment**, which browsers never send to servers, so
  they don't end up in access logs. The client moves them into localStorage and
  strips them from the address bar.
- Only hashes are stored. SHA-256 is enough because the tokens are
  high-entropy; bcrypt-style slow hashing is for guessable passwords.
- Claiming is first-come-first-served via
  `UPDATE … WHERE claim_token_hash IS NULL`. Under concurrency, Postgres
  re-checks the WHERE clause after the competing row lock is released, so
  exactly one claim wins.
- An admin can reset a claim. This invalidates the old link and **deletes the
  votes cast under it**, since they may not have come from the real player.

## Decisions & trade-offs

| Decision | Why | Cost / what I'd revisit |
|---|---|---|
| Neon HTTP driver | Stateless serverless functions; no connection pool to exhaust | No interactive transactions, so every multi-row write is a single CTE statement (create group + import roster; delete + upsert votes) |
| Integrity in the DB (composite FKs, CHECKs, unique index on `lower(name)`) | Holds even if the API has a bug; tests assert the DB rejects bad rows directly | Error mapping in the API (e.g. `23505` → 409) |
| Link-based identity instead of accounts | Zero friction for a WhatsApp group of friends | One person *could* claim a second free name from another browser. Mitigated by admin reset; real accounts (OAuth) would fix it |
| Nobody sees individual votes; only the admin sees averages | Avoids social drama; the API never returns other people's votes, and returns ratings only with the admin token | Who gets paired with whom still leaks a little (e.g. adding a guest with a chosen rating and watching where they land). Inherent to any balancer players can run; rate limiting would make probing slower |
| Balance on team **totals** | Matches the group's mental model | With uneven sizes (4/3/3) equal totals means the 4-player team has a weaker average. Open question: equalize totals or averages? |
| Idempotent `CREATE … IF NOT EXISTS` schema | Simple for v1 | Needs real versioned migrations before the schema changes |
| No rate limiting yet | Small private groups | Add per-IP limits on claim / create before wider use |

## Testing
- `src/balance.test.js`: property-based invariants plus a brute-force oracle.
- `server/app.test.js`: 37 API tests against real Postgres (PGlite in memory),
  covering auth boundaries, privacy (non-admins never receive a rating or a
  rule), server-side team making with rules, cross-group isolation, claim races, DB
  constraints and the rating formula. Caveat: PGlite runs queries one at a time,
  so the concurrent-claim test checks the logic, not true parallelism.
- `src/importParser.test.js`: roster paste formats.
- A manual Playwright run covered the full flow in two browsers (create → claim
  → vote → privacy → balance → reset).
