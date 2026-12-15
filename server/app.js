// HTTP API. Runtime-agnostic (Hono on Web Request/Response), so the same app
// runs as a Vercel function, inside the Vite dev server, and in tests via
// app.request().
//
// Auth model: capability URLs. Three secrets:
//   • group slug         → in the shared link; lets you view the roster and
//                          claim an unclaimed name
//   • admin token        → returned once on group creation (X-Admin-Token)
//   • player token       → returned once when you claim a name (X-Player-Token)
// Tokens are 192-bit random values; only their SHA-256 hash is stored, so a
// database leak doesn't leak working links. (No bcrypt needed — slow hashing
// protects low-entropy passwords, these aren't.)
//
// Privacy: individual votes are never returned, except a player's own votes
// to that player. Ratings (the averages) are returned only to the admin;
// everyone else gets names, and teams are balanced here on the server so the
// ratings never reach their browser.
import { Hono } from 'hono'
import { createHash, randomBytes } from 'node:crypto'
import { blendedRating, MAX_VOTE, MIN_VOTE } from '../src/rating.js'
import { balanceTeams, exactAssign, RulesInfeasibleError, shuffleTeams, spread } from '../src/balance.js'
import { DEFAULT_NUM_TEAMS, DEFAULT_SPORT, SPORTS, TEAM_COUNTS } from '../src/sports.js'
import { COLOR_SETS, CUSTOM, GAME_TIME_RE, MAX_TEAMS_COLORS, PALETTE } from '../src/teamColors.js'

const MAX_PLAYERS_PER_REQUEST = 80
const MAX_TOGETHER = 3
const MAX_RULES = 30
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const newToken = () => randomBytes(24).toString('base64url')
export const hashToken = (token) => createHash('sha256').update(token).digest('hex')
const newSlug = () => randomBytes(6).toString('base64url')

class HttpError extends Error {
  constructor(status, code, detail) {
    super(code)
    this.status = status
    this.code = code
    this.detail = detail
  }
}
const fail = (status, code, detail) => {
  throw new HttpError(status, code, detail)
}

// ---------------------------------------------------------------- validation
function cleanName(value, max, field = 'name') {
  if (typeof value !== 'string') fail(400, 'invalid_name', field)
  const name = value.trim().replace(/\s+/g, ' ')
  if (name.length < 1 || name.length > max) fail(400, 'invalid_name', field)
  return name
}

/** Baseline rating 1.00–5.00 (≤ 2 decimals) → integer hundredths, or null. */
function baselineUnits(value) {
  if (value === undefined || value === null || value === '') return null
  const n = Number(value)
  const units = Math.round(n * 100)
  if (!Number.isFinite(n) || units < 100 || units > 500 || Math.abs(n * 100 - units) > 1e-6) {
    fail(400, 'invalid_rating', String(value))
  }
  return units
}

function parsePlayerList(list) {
  if (!Array.isArray(list) || list.length > MAX_PLAYERS_PER_REQUEST) fail(400, 'invalid_players')
  const seen = new Set()
  return list.map((p) => {
    const name = cleanName(p?.name, 40)
    const key = name.toLowerCase()
    if (seen.has(key)) fail(400, 'duplicate_name', name)
    seen.add(key)
    return { name, baseline: baselineUnits(p?.rating) }
  })
}

function cleanSport(value) {
  if (value === undefined) return DEFAULT_SPORT
  if (!Object.hasOwn(SPORTS, value)) fail(400, 'invalid_setting', 'sport')
  return value
}

function cleanNumTeams(value) {
  if (value === undefined) return DEFAULT_NUM_TEAMS
  if (!TEAM_COUNTS.includes(value)) fail(400, 'invalid_setting', 'numTeams')
  return value
}

async function readJson(c) {
  try {
    return await c.req.json()
  } catch {
    fail(400, 'invalid_json')
  }
}

// ------------------------------------------------------------------- the app
export function createApp({ db }) {
  const app = new Hono().basePath('/api')

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json({ error: err.code, detail: err.detail }, err.status)
    }
    if (err?.code === '23505') return c.json({ error: 'duplicate_name' }, 409) // unique_violation
    console.error(err)
    return c.json({ error: 'internal' }, 500)
  })

  /** Load the group by slug and work out who is calling. */
  async function context(c) {
    const [group] = await db.query(
      `SELECT id, slug, name, admin_token_hash, baseline_weight, variety_units, sport, num_teams, place,
              game_time, colors, custom_colors
       FROM groups WHERE slug = $1`,
      [c.req.param('slug')]
    )
    if (!group) fail(404, 'group_not_found')

    const adminToken = c.req.header('x-admin-token')
    const isAdmin = !!adminToken && hashToken(adminToken) === group.admin_token_hash

    let me = null
    const playerToken = c.req.header('x-player-token')
    if (playerToken) {
      ;[me] = await db.query(
        'SELECT id, name FROM players WHERE claim_token_hash = $1 AND group_id = $2 AND active',
        [hashToken(playerToken), group.id]
      )
    }
    return { group, isAdmin, me: me ?? null }
  }

  const requireAdmin = (ctx) => ctx.isAdmin || fail(403, 'admin_only')
  const requirePlayer = (ctx) => ctx.me || fail(403, 'player_only')
  const playerIdParam = (c) => {
    const id = c.req.param('id')
    if (!UUID_RE.test(id)) fail(404, 'player_not_found')
    return id
  }

  // Create a group (optionally importing the roster + baseline ratings) in a
  // single statement, so it's atomic without an interactive transaction.
  app.post('/groups', async (c) => {
    const body = await readJson(c)
    const name = cleanName(body?.name, 60, 'group')
    const players = parsePlayerList(body?.players ?? [])
    const sport = cleanSport(body?.sport)
    const numTeams = cleanNumTeams(body?.numTeams)
    const slug = newSlug()
    const adminToken = newToken()

    await db.query(
      `WITH g AS (
         INSERT INTO groups (slug, name, admin_token_hash, sport, num_teams) VALUES ($1, $2, $3, $6, $7) RETURNING id
       )
       INSERT INTO players (group_id, name, baseline_units)
       SELECT g.id, t.name, t.baseline
       FROM g, unnest($4::text[], $5::smallint[]) AS t(name, baseline)`,
      [slug, name, hashToken(adminToken), players.map((p) => p.name), players.map((p) => p.baseline), sport, numTeams]
    )
    return c.json({ slug, adminToken }, 201)
  })

  /** Every player in the group with their blended rating. Votes from deactivated players don't count. */
  async function ratedPlayers(group) {
    const rows = await db.query(
      `SELECT p.id, p.name, p.baseline_units, p.active,
              p.claim_token_hash IS NOT NULL AS claimed,
              COALESCE(SUM(v.rating) FILTER (WHERE r.active), 0)::int AS vote_sum,
              COUNT(v.rating) FILTER (WHERE r.active)::int AS vote_count
       FROM players p
       LEFT JOIN votes v ON v.ratee_id = p.id
       LEFT JOIN players r ON r.id = v.rater_id
       WHERE p.group_id = $1
       GROUP BY p.id
       ORDER BY lower(p.name)`,
      [group.id]
    )
    return rows.map((p) => {
      const baseline = p.baseline_units == null ? null : p.baseline_units / 100
      return {
        ...p,
        baseline,
        rating: blendedRating({
          baseline,
          voteSum: p.vote_sum,
          voteCount: p.vote_count,
          baselineWeight: group.baseline_weight,
        }),
      }
    })
  }

  /** Team rules of the group: [{ id, kind, playerIds }]. Admin-only data. */
  async function loadRules(group) {
    const rows = await db.query(
      `SELECT r.id, r.kind, array_agg(rp.player_id ORDER BY rp.player_id) AS player_ids
       FROM rules r JOIN rule_players rp ON rp.rule_id = r.id
       WHERE r.group_id = $1
       GROUP BY r.id
       ORDER BY min(r.created_at), r.id`,
      [group.id]
    )
    return rows.map((r) => ({ id: r.id, kind: r.kind, playerIds: r.player_ids }))
  }

  // Roster. Ratings only for the admin.
  app.get('/groups/:slug', async (c) => {
    const ctx = await context(c)
    const players = (await ratedPlayers(ctx.group))
      .filter((p) => p.active || ctx.isAdmin)
      .map((p) => ({
        id: p.id,
        name: p.name,
        claimed: p.claimed,
        ...(ctx.isAdmin && {
          rating: p.rating,
          voteCount: p.vote_count,
          active: p.active,
          baseline: p.baseline,
        }),
      }))

    let me = null
    if (ctx.me) {
      const mine = await db.query('SELECT ratee_id, rating FROM votes WHERE rater_id = $1', [ctx.me.id])
      me = {
        id: ctx.me.id,
        name: ctx.me.name,
        votes: Object.fromEntries(mine.map((v) => [v.ratee_id, v.rating])),
      }
    }

    return c.json({
      group: {
        slug: ctx.group.slug,
        name: ctx.group.name,
        baselineWeight: ctx.group.baseline_weight,
        varietyMargin: ctx.group.variety_units / 100,
        sport: ctx.group.sport,
        numTeams: ctx.group.num_teams,
        place: ctx.group.place,
        gameTime: ctx.group.game_time,
        colors: ctx.group.colors,
        customColors: ctx.group.custom_colors,
      },
      isAdmin: ctx.isAdmin,
      me,
      players,
      ...(ctx.isAdmin && { rules: await loadRules(ctx.group) }),
    })
  })

  // Balance tonight's players: { playerIds: [...], guests: [{ name, rating }] }.
  // Runs here rather than in the browser so non-admins never receive ratings.
  // Teams come back in random order (shuffleTeams); non-admins get names only,
  // no per-player ratings or team totals (with 3 players, totals = ratings).
  app.post('/groups/:slug/teams', async (c) => {
    const ctx = await context(c)
    const body = await readJson(c)
    const ids = body?.playerIds ?? []
    const guests = body?.guests ?? []
    if (!Array.isArray(ids) || !Array.isArray(guests)) fail(400, 'invalid_players')
    const numTeams = ctx.group.num_teams
    const total = ids.length + guests.length
    if (total < numTeams || total > MAX_PLAYERS_PER_REQUEST) fail(400, 'invalid_players')

    const roster = new Map((await ratedPlayers(ctx.group)).filter((p) => p.active).map((p) => [p.id, p]))
    if (new Set(ids).size !== ids.length) fail(400, 'invalid_players')
    const pool = ids.map((id) => {
      const p = typeof id === 'string' && roster.get(id)
      if (!p) fail(400, 'player_not_found', String(id))
      return { id: p.id, name: p.name, ranking: p.rating }
    })
    // A guest can come as someone's "plus one" (with: a player picked tonight):
    // that pairing is a together rule for this game only, never saved.
    const picked = new Set(ids)
    const guestLinks = []
    guests.forEach((g, i) => {
      const rating = baselineUnits(g?.rating)
      if (rating == null) fail(400, 'invalid_rating')
      const id = `guest-${i}`
      pool.push({ id, name: cleanName(g?.name, 60), ranking: rating / 100 })
      if (g.with != null) {
        if (!picked.has(g.with)) fail(400, 'player_not_found', String(g.with))
        guestLinks.push([id, g.with])
      }
    })

    // The admin's rules apply to everyone's team making; only the admin can
    // see them, along with how much balance they cost.
    const rules = await loadRules(ctx.group)
    const byKind = (kind) => rules.filter((r) => r.kind === kind).map((r) => r.playerIds)
    let balanced
    try {
      balanced = balanceTeams(pool, numTeams, {
        rules: { together: [...byKind('together'), ...guestLinks], apart: byKind('apart') },
        margin: ctx.group.variety_units / 100,
      })
    } catch (err) {
      if (err instanceof RulesInfeasibleError) fail(422, 'rules_infeasible')
      throw err
    }

    const teams = shuffleTeams(balanced)
    return c.json({
      teams: teams.map((t) => ({
        players: t.players.map((p) => ({ id: p.id, name: p.name, ...(ctx.isAdmin && { ranking: p.ranking }) })),
        ...(ctx.isAdmin && { sum: t.sum }),
      })),
      ...(ctx.isAdmin && rules.length + guestLinks.length > 0 && { spreadWithoutRules: spread(exactAssign(pool, numTeams).teams) }),
    })
  })

  // Group settings (admin), any subset of:
  //   varietyMargin: 0–1   0 = most balanced split, the same every time;
  //                        > 0 = a random split within best + margin
  //   sport, numTeams      see src/sports.js
  //   place: string | null default venue for the WhatsApp message
  //   gameTime: "HH:MM"    default kick-off time for the WhatsApp message
  //   colors               bib colour set, see src/teamColors.js
  // (place and time can still be changed per game on the teams screen; that
  // edit isn't saved)
  app.patch('/groups/:slug', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const body = await readJson(c)
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_body')

    const sets = []
    const params = [ctx.group.id]
    const set = (column, value) => {
      params.push(value)
      sets.push(`${column} = $${params.length}`)
    }
    if ('varietyMargin' in body) {
      const units = Math.round(Number(body.varietyMargin) * 100)
      if (typeof body.varietyMargin !== 'number' || !(units >= 0 && units <= 100)) fail(400, 'invalid_setting', 'varietyMargin')
      set('variety_units', units)
    }
    if ('sport' in body) set('sport', cleanSport(body.sport ?? null))
    if ('numTeams' in body) set('num_teams', cleanNumTeams(body.numTeams ?? null))
    if ('place' in body) {
      const empty = body.place === null || (typeof body.place === 'string' && body.place.trim() === '')
      set('place', empty ? null : cleanName(body.place, 40, 'place'))
    }
    if ('gameTime' in body) {
      if (typeof body.gameTime !== 'string' || !GAME_TIME_RE.test(body.gameTime)) fail(400, 'invalid_setting', 'gameTime')
      set('game_time', body.gameTime)
    }
    if ('colors' in body) {
      const preset = typeof body.colors === 'string' && Object.hasOwn(COLOR_SETS, body.colors)
      if (!preset && body.colors !== CUSTOM) fail(400, 'invalid_setting', 'colors')
      set('colors', body.colors)
    }
    if ('customColors' in body) {
      // One colour per team, in team order: 1–4 different palette colours.
      const list = body.customColors
      const ok =
        Array.isArray(list) &&
        list.length >= 1 &&
        list.length <= MAX_TEAMS_COLORS &&
        list.every((c) => typeof c === 'string' && Object.hasOwn(PALETTE, c)) &&
        new Set(list).size === list.length
      if (!ok) fail(400, 'invalid_setting', 'customColors')
      set('custom_colors', list)
    }
    if (sets.length === 0) fail(400, 'nothing_to_update')

    await db.query(`UPDATE groups SET ${sets.join(', ')} WHERE id = $1`, params)
    return c.json({ ok: true })
  })

  // Team rules (admin): { kind: 'together' | 'apart', playerIds: [...] }.
  // "together" = same team; "apart" = all on different teams, so at most one
  // player per team.
  app.post('/groups/:slug/rules', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const body = await readJson(c)
    const kind = body?.kind
    if (kind !== 'together' && kind !== 'apart') fail(400, 'invalid_rule')
    const ids = body?.playerIds
    // Checked against the current team count; if the admin later lowers it,
    // team making answers rules_infeasible, which says what to fix.
    const max = kind === 'together' ? MAX_TOGETHER : ctx.group.num_teams
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > max) fail(400, 'invalid_rule')
    if (!ids.every((id) => typeof id === 'string' && UUID_RE.test(id)) || new Set(ids).size !== ids.length) {
      fail(400, 'invalid_rule')
    }

    const [{ count }] = await db.query('SELECT count(*)::int AS count FROM rules WHERE group_id = $1', [ctx.group.id])
    if (count >= MAX_RULES) fail(400, 'too_many_rules')
    const found = await db.query('SELECT id FROM players WHERE group_id = $1 AND id = ANY($2::uuid[])', [ctx.group.id, ids])
    if (found.length !== ids.length) fail(400, 'player_not_found')

    // One statement: rule + its players. The composite FK would also reject a
    // player from another group if the check above were ever skipped.
    const [row] = await db.query(
      `WITH r AS (INSERT INTO rules (group_id, kind) VALUES ($1, $2) RETURNING id),
            p AS (INSERT INTO rule_players (group_id, rule_id, player_id)
                  SELECT $1, r.id, unnest($3::uuid[]) FROM r)
       SELECT id FROM r`,
      [ctx.group.id, kind, ids]
    )
    return c.json({ id: row.id }, 201)
  })

  app.delete('/groups/:slug/rules/:id', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const id = c.req.param('id')
    if (!UUID_RE.test(id)) fail(404, 'rule_not_found')
    const rows = await db.query('DELETE FROM rules WHERE id = $1 AND group_id = $2 RETURNING id', [id, ctx.group.id])
    if (rows.length === 0) fail(404, 'rule_not_found')
    return c.json({ ok: true })
  })

  // Add players / import baselines. Re-importing an existing name updates its
  // baseline (if given) and reactivates it.
  app.post('/groups/:slug/players', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const players = parsePlayerList((await readJson(c))?.players)
    await db.query(
      `INSERT INTO players (group_id, name, baseline_units)
       SELECT $1, t.name, t.baseline FROM unnest($2::text[], $3::smallint[]) AS t(name, baseline)
       ON CONFLICT (group_id, lower(name)) DO UPDATE
         SET baseline_units = COALESCE(EXCLUDED.baseline_units, players.baseline_units),
             active = true`,
      [ctx.group.id, players.map((p) => p.name), players.map((p) => p.baseline)]
    )
    return c.json({ ok: true })
  })

  app.patch('/groups/:slug/players/:id', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const id = playerIdParam(c)
    const body = await readJson(c)
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_body')

    const sets = []
    const params = [id, ctx.group.id]
    if ('name' in body) {
      params.push(cleanName(body.name, 40))
      sets.push(`name = $${params.length}`)
    }
    if ('rating' in body) {
      params.push(baselineUnits(body.rating))
      sets.push(`baseline_units = $${params.length}`)
    }
    if ('active' in body) {
      if (typeof body.active !== 'boolean') fail(400, 'invalid_active')
      params.push(body.active)
      sets.push(`active = $${params.length}`)
    }
    if (sets.length === 0) fail(400, 'nothing_to_update')

    const rows = await db.query(
      `UPDATE players SET ${sets.join(', ')} WHERE id = $1 AND group_id = $2 RETURNING id`,
      params
    )
    if (rows.length === 0) fail(404, 'player_not_found')
    return c.json({ ok: true })
  })

  // "This is me." The WHERE clause makes it first-come-first-served even under
  // concurrent requests: only one UPDATE can see claim_token_hash IS NULL.
  app.post('/groups/:slug/players/:id/claim', async (c) => {
    const ctx = await context(c)
    const id = playerIdParam(c)
    // Stops accidental double claims from the same browser. Not a security
    // boundary: a fresh browser could still claim another free name, which is
    // why the admin can reset claims.
    if (ctx.me) fail(409, 'already_identified')
    const token = newToken()
    const rows = await db.query(
      `UPDATE players SET claim_token_hash = $1, claimed_at = now()
       WHERE id = $2 AND group_id = $3 AND active AND claim_token_hash IS NULL
       RETURNING id`,
      [hashToken(token), id, ctx.group.id]
    )
    if (rows.length === 0) {
      const [exists] = await db.query('SELECT 1 FROM players WHERE id = $1 AND group_id = $2 AND active', [
        id,
        ctx.group.id,
      ])
      fail(exists ? 409 : 404, exists ? 'already_claimed' : 'player_not_found')
    }
    return c.json({ playerToken: token }, 201)
  })

  // Admin undo for a wrong/lost claim. The votes cast under that claim are
  // deleted too — they may not have come from the real player.
  app.delete('/groups/:slug/players/:id/claim', async (c) => {
    const ctx = await context(c)
    requireAdmin(ctx)
    const id = playerIdParam(c)
    const rows = await db.query(
      `WITH removed AS (DELETE FROM votes WHERE rater_id = $1 AND group_id = $2)
       UPDATE players SET claim_token_hash = NULL, claimed_at = NULL
       WHERE id = $1 AND group_id = $2 RETURNING id`,
      [id, ctx.group.id]
    )
    if (rows.length === 0) fail(404, 'player_not_found')
    return c.json({ ok: true })
  })

  // Save my votes: { votes: { [playerId]: 1..5 | null } }. null removes a vote.
  // Upserts + deletes in one statement; ids from other groups or inactive
  // players are silently ignored by the join.
  app.put('/groups/:slug/votes', async (c) => {
    const ctx = await context(c)
    const me = requirePlayer(ctx)
    const votes = (await readJson(c))?.votes
    if (!votes || typeof votes !== 'object' || Array.isArray(votes)) fail(400, 'invalid_votes')

    const entries = Object.entries(votes)
    if (entries.length > MAX_PLAYERS_PER_REQUEST) fail(400, 'invalid_votes')
    const upsertIds = []
    const upsertRatings = []
    const deleteIds = []
    for (const [id, rating] of entries) {
      if (!UUID_RE.test(id)) fail(400, 'invalid_player_id', id)
      if (id === me.id) fail(400, 'cannot_rate_self')
      if (rating === null) {
        deleteIds.push(id)
      } else if (Number.isInteger(rating) && rating >= MIN_VOTE && rating <= MAX_VOTE) {
        upsertIds.push(id)
        upsertRatings.push(rating)
      } else {
        fail(400, 'invalid_rating', String(rating))
      }
    }

    await db.query(
      `WITH removed AS (
         DELETE FROM votes WHERE rater_id = $2 AND ratee_id = ANY($5::uuid[])
       )
       INSERT INTO votes (group_id, rater_id, ratee_id, rating)
       SELECT $1, $2, t.id, t.rating
       FROM unnest($3::uuid[], $4::smallint[]) AS t(id, rating)
       JOIN players p ON p.id = t.id AND p.group_id = $1 AND p.active
       ON CONFLICT (rater_id, ratee_id) DO UPDATE SET rating = EXCLUDED.rating, updated_at = now()`,
      [ctx.group.id, me.id, upsertIds, upsertRatings, deleteIds]
    )
    return c.json({ ok: true })
  })

  app.all('*', (c) => c.json({ error: 'not_found' }, 404))
  return app
}
