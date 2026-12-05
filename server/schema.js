// Single source of truth for the schema. Idempotent, so it can run on every
// cold start in dev and via `npm run db:migrate` against Neon.
//
// Integrity rules live in the database, not just the API:
//   • votes carry group_id with composite FKs, so a vote can never link
//     players from two different groups
//   • a player can't rate themselves, ratings are whole numbers 1–5
//   • names are unique per group, case-insensitively
//   • a team rule (together / apart) can only name players of its own group
//     (same composite-FK trick as votes)
//   • only token *hashes* are stored
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             text NOT NULL UNIQUE,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  admin_token_hash text NOT NULL,
  baseline_weight  smallint NOT NULL DEFAULT 5 CHECK (baseline_weight BETWEEN 0 AND 50),
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Variety margin in hundredths of a rating point; 0 = most balanced split,
-- the same every time (default). Added after launch, hence ALTER.
ALTER TABLE groups ADD COLUMN IF NOT EXISTS variety_units smallint NOT NULL DEFAULT 0
  CHECK (variety_units BETWEEN 0 AND 100);

-- Group settings added after launch (existing groups keep football, 3 teams).
-- place = venue shown in the WhatsApp message ("... at 20:00 at <place>").
ALTER TABLE groups ADD COLUMN IF NOT EXISTS sport text NOT NULL DEFAULT 'football'
  CHECK (sport IN ('football', 'basketball', 'volleyball', 'other'));
ALTER TABLE groups ADD COLUMN IF NOT EXISTS num_teams smallint NOT NULL DEFAULT 3
  CHECK (num_teams BETWEEN 2 AND 4);
ALTER TABLE groups ADD COLUMN IF NOT EXISTS place text
  CHECK (length(place) BETWEEN 1 AND 40);
-- Usual kick-off time and bib colours (src/teamColors.js; the key list is
-- validated by the API so adding a set needs no migration).
ALTER TABLE groups ADD COLUMN IF NOT EXISTS game_time text NOT NULL DEFAULT '20:00'
  CHECK (game_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE groups ADD COLUMN IF NOT EXISTS colors text NOT NULL DEFAULT 'classic'
  CHECK (length(colors) BETWEEN 1 AND 20);
-- colors = 'custom': the colour picked for each team, in order (palette keys).
ALTER TABLE groups ADD COLUMN IF NOT EXISTS custom_colors text[]
  CHECK (cardinality(custom_colors) BETWEEN 1 AND 4);

CREATE TABLE IF NOT EXISTS players (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id         uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  baseline_units   smallint CHECK (baseline_units BETWEEN 100 AND 500),
  claim_token_hash text UNIQUE,
  claimed_at       timestamptz,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS players_group_name_ci ON players (group_id, lower(name));

CREATE TABLE IF NOT EXISTS votes (
  group_id   uuid NOT NULL,
  rater_id   uuid NOT NULL,
  ratee_id   uuid NOT NULL,
  rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rater_id, ratee_id),
  CHECK (rater_id <> ratee_id),
  FOREIGN KEY (group_id, rater_id) REFERENCES players(group_id, id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, ratee_id) REFERENCES players(group_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS votes_ratee ON votes (ratee_id);

CREATE TABLE IF NOT EXISTS rules (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('together', 'apart')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, id)
);

CREATE TABLE IF NOT EXISTS rule_players (
  group_id  uuid NOT NULL,
  rule_id   uuid NOT NULL,
  player_id uuid NOT NULL,
  PRIMARY KEY (rule_id, player_id),
  FOREIGN KEY (group_id, rule_id) REFERENCES rules(group_id, id) ON DELETE CASCADE,
  FOREIGN KEY (group_id, player_id) REFERENCES players(group_id, id) ON DELETE CASCADE
);
`

/** Split into single statements (Neon's HTTP driver runs one at a time). */
export const SCHEMA_STATEMENTS = SCHEMA.split(/;\s*$/m)
  .map((s) => s.trim())
  .filter(Boolean)
