# Architecture

```mermaid
flowchart LR
  subgraph Phone["Player's phone (React SPA)"]
    UI[Teams / Rate / Manage tabs]
    LS[(localStorage<br/>admin + player tokens)]
    BAL[balance.js<br/>greedy → swaps → B&B]
  end

  subgraph Vercel
    CDN[Static hosting<br/>index.html + assets]
    FN[Serverless function<br/>api/index.js → Hono app]
  end

  DB[(Neon Postgres<br/>groups · players · votes)]

  UI -- "GET /g/:slug" --> CDN
  UI -- "JSON + X-Admin-Token / X-Player-Token" --> FN
  FN -- "SQL over HTTPS<br/>(1 statement per request)" --> DB
  UI <--> LS
  UI --> BAL
```

- **Team balancing runs in the browser.** The server only supplies the roster
  and ratings. That means no server CPU cost, generation works instantly, and
  the API stays small.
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
```

**Rating** = (baseline × 5 + sum of votes) / (5 + number of votes). The
imported rating acts as 5 virtual votes, a Bayesian-style prior. A single early
vote can't swing it, but peer opinion dominates after about 20 votes. A player
with no baseline gets the plain mean, or 3 if they have no votes.

## Identity & auth: capability URLs

| Link | Grants | Stored server-side as |
|---|---|---|
| `/g/<slug>` (sent to the WhatsApp group) | view roster, claim an unclaimed name | slug (48 random bits) |
| `/g/<slug>#admin=<token>` | manage roster, reset claims | SHA-256 of 192-bit token |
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
| Averages only, never individual votes | Avoids social drama; the API never returns other people's votes | With very few votes, the average can still hint at a single vote. Could hide averages until N ≥ 3 |
| Balance on team **totals** | Matches the group's mental model | With uneven sizes (4/3/3) equal totals means the 4-player team has a weaker average. Open question: equalize totals or averages? |
| Idempotent `CREATE … IF NOT EXISTS` schema | Simple for v1 | Needs real versioned migrations before the schema changes |
| No rate limiting yet | Small private groups | Add per-IP limits on claim / create before wider use |

## Testing
- `src/balance.test.js`: property-based invariants plus a brute-force oracle.
- `server/app.test.js`: 20 API tests against real Postgres (PGlite in memory),
  covering auth boundaries, privacy, cross-group isolation, claim races, DB
  constraints and the rating formula. Caveat: PGlite runs queries one at a time,
  so the concurrent-claim test checks the logic, not true parallelism.
- `src/importParser.test.js`: roster paste formats.
- A manual Playwright run covered the full flow in two browsers (create → claim
  → vote → privacy → balance → reset).
