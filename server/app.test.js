import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { createPgliteDb } from './db/pglite.js'
import { blendedRating } from '../src/rating.js'

let db
let app

beforeAll(async () => {
  db = await createPgliteDb() // in-memory, real Postgres
  app = createApp({ db })
})
afterAll(() => db.close())

async function call(method, path, { body, admin, player } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (admin) headers['x-admin-token'] = admin
  if (player) headers['x-player-token'] = player
  const res = await app.request(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json() }
}

async function newGroup(players = [{ name: 'Dani', rating: 4 }, { name: 'Moshe' }, { name: 'Avi', rating: 2.5 }]) {
  const { status, body } = await call('POST', '/groups', { body: { name: 'Tuesday', players } })
  expect(status).toBe(201)
  const { slug, adminToken } = body
  const roster = (await call('GET', `/groups/${slug}`)).body.players
  const id = Object.fromEntries(roster.map((p) => [p.name, p.id]))
  return { slug, admin: adminToken, id }
}

async function claim(slug, playerId) {
  const res = await call('POST', `/groups/${slug}/players/${playerId}/claim`)
  expect(res.status).toBe(201)
  return res.body.playerToken
}

describe('blendedRating', () => {
  it('uses the baseline as weighted virtual votes', () => {
    expect(blendedRating({ baseline: 4, voteSum: 0, voteCount: 0, baselineWeight: 5 })).toBe(4)
    expect(blendedRating({ baseline: 4, voteSum: 10, voteCount: 5, baselineWeight: 5 })).toBe(3)
    expect(blendedRating({ baseline: null, voteSum: 9, voteCount: 2, baselineWeight: 5 })).toBe(4.5)
    expect(blendedRating({ baseline: null, voteSum: 0, voteCount: 0, baselineWeight: 5 })).toBe(3)
  })
})

describe('groups', () => {
  it('creates a group with an imported roster', async () => {
    const { slug, admin } = await newGroup()
    const { body } = await call('GET', `/groups/${slug}`, { admin })
    expect(body.group.name).toBe('Tuesday')
    expect(body.players.map((p) => [p.name, p.rating])).toEqual([
      ['Avi', 2.5],
      ['Dani', 4],
      ['Moshe', 3],
    ])
  })

  it('non-admins get names only, never ratings', async () => {
    const { slug, id } = await newGroup()
    const player = await claim(slug, id.Dani)
    for (const auth of [{}, { player }]) {
      const { body } = await call('GET', `/groups/${slug}`, auth)
      expect(body.isAdmin).toBe(false)
      expect(body.players.map((p) => p.name)).toEqual(['Avi', 'Dani', 'Moshe'])
      for (const p of body.players) {
        expect(Object.keys(p).sort()).toEqual(['claimed', 'id', 'name'])
      }
    }
  })

  it('rejects bad input', async () => {
    expect((await call('POST', '/groups', { body: { name: '' } })).status).toBe(400)
    const dup = await call('POST', '/groups', { body: { name: 'x', players: [{ name: 'Dani' }, { name: 'dani' }] } })
    expect(dup.body.error).toBe('duplicate_name')
    const rating = await call('POST', '/groups', { body: { name: 'x', players: [{ name: 'A', rating: 6 }] } })
    expect(rating.body.error).toBe('invalid_rating')
    expect((await call('GET', '/groups/nope')).status).toBe(404)
  })

  it('recognises the admin token, and only that token', async () => {
    const { slug, admin } = await newGroup()
    expect((await call('GET', `/groups/${slug}`, { admin })).body.isAdmin).toBe(true)
    expect((await call('GET', `/groups/${slug}`, { admin: 'wrong' })).body.isAdmin).toBe(false)
    const other = await newGroup()
    expect((await call('GET', `/groups/${slug}`, { admin: other.admin })).body.isAdmin).toBe(false)
  })
})

describe('admin roster management', () => {
  it('adds players and updates baselines on re-import', async () => {
    const { slug, admin } = await newGroup()
    const res = await call('POST', `/groups/${slug}/players`, {
      admin,
      body: { players: [{ name: 'Yossi', rating: 3.75 }, { name: 'DANI', rating: 4.5 }] },
    })
    expect(res.status).toBe(200)
    const players = (await call('GET', `/groups/${slug}`, { admin })).body.players
    expect(players.find((p) => p.name === 'Yossi').rating).toBe(3.75)
    expect(players.find((p) => p.name === 'Dani').baseline).toBe(4.5)
    expect(players).toHaveLength(4)
  })

  it('deactivated players disappear for non-admins', async () => {
    const { slug, admin, id } = await newGroup()
    await call('PATCH', `/groups/${slug}/players/${id.Moshe}`, { admin, body: { active: false } })
    expect((await call('GET', `/groups/${slug}`)).body.players.map((p) => p.name)).toEqual(['Avi', 'Dani'])
    expect((await call('GET', `/groups/${slug}`, { admin })).body.players).toHaveLength(3)
  })

  it('rename to an existing name is a 409', async () => {
    const { slug, admin, id } = await newGroup()
    const res = await call('PATCH', `/groups/${slug}/players/${id.Moshe}`, { admin, body: { name: 'avi' } })
    expect(res.status).toBe(409)
  })

  it('is forbidden without the admin token', async () => {
    const { slug, id } = await newGroup()
    const player = await claim(slug, id.Dani)
    expect((await call('POST', `/groups/${slug}/players`, { player, body: { players: [] } })).status).toBe(403)
    expect((await call('PATCH', `/groups/${slug}/players/${id.Avi}`, { body: { active: false } })).status).toBe(403)
    expect((await call('DELETE', `/groups/${slug}/players/${id.Dani}/claim`)).status).toBe(403)
  })
})

describe('claiming a name', () => {
  it('is first come, first served', async () => {
    const { slug, id } = await newGroup()
    await claim(slug, id.Dani)
    const again = await call('POST', `/groups/${slug}/players/${id.Dani}/claim`)
    expect(again.status).toBe(409)
    expect(again.body.error).toBe('already_claimed')
  })

  it('only one of many concurrent claims wins', async () => {
    const { slug, id } = await newGroup()
    const results = await Promise.all(
      Array.from({ length: 8 }, () => call('POST', `/groups/${slug}/players/${id.Avi}/claim`))
    )
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toHaveLength(7)
  })

  it('the token identifies the player', async () => {
    const { slug, id } = await newGroup()
    const player = await claim(slug, id.Dani)
    const { body } = await call('GET', `/groups/${slug}`, { player })
    expect(body.me).toEqual({ id: id.Dani, name: 'Dani', votes: {} })
    expect(body.players.find((p) => p.name === 'Dani').claimed).toBe(true)
  })

  it('one browser cannot claim two names', async () => {
    const { slug, id } = await newGroup()
    const player = await claim(slug, id.Dani)
    const res = await call('POST', `/groups/${slug}/players/${id.Avi}/claim`, { player })
    expect(res.body.error).toBe('already_identified')
  })

  it("a player token from another group doesn't work here", async () => {
    const a = await newGroup()
    const b = await newGroup()
    const player = await claim(a.slug, a.id.Dani)
    expect((await call('GET', `/groups/${b.slug}`, { player })).body.me).toBeNull()
    expect((await call('PUT', `/groups/${b.slug}/votes`, { player, body: { votes: {} } })).status).toBe(403)
  })
})

describe('voting', () => {
  it('blends votes into the rating and keeps them private', async () => {
    const { slug, admin, id } = await newGroup()
    const dani = await claim(slug, id.Dani)
    const avi = await claim(slug, id.Avi)

    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: 5, [id.Avi]: 1 } } })
    await call('PUT', `/groups/${slug}/votes`, { player: avi, body: { votes: { [id.Moshe]: 4 } } })

    const adminView = (await call('GET', `/groups/${slug}`, { admin })).body
    const moshe = adminView.players.find((p) => p.name === 'Moshe')
    expect(moshe).toMatchObject({ rating: 4.5, voteCount: 2 }) // no baseline → plain mean
    const aviRow = adminView.players.find((p) => p.name === 'Avi')
    expect(aviRow.rating).toBe(Math.round(((2.5 * 5 + 1) / 6) * 100) / 100) // baseline 2.5 ×5 + one vote
    // Not even the admin sees individual votes.
    expect(JSON.stringify(adminView)).not.toMatch(/"votes"/)

    // Each player sees only their own votes.
    const mine = (await call('GET', `/groups/${slug}`, { player: avi })).body.me.votes
    expect(mine).toEqual({ [id.Moshe]: 4 })
  })

  it('updates and removes votes', async () => {
    const { slug, id } = await newGroup()
    const dani = await claim(slug, id.Dani)
    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: 2 } } })
    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: 4 } } })
    let me = (await call('GET', `/groups/${slug}`, { player: dani })).body.me
    expect(me.votes).toEqual({ [id.Moshe]: 4 })
    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: null } } })
    me = (await call('GET', `/groups/${slug}`, { player: dani })).body.me
    expect(me.votes).toEqual({})
  })

  it('validates votes', async () => {
    const { slug, id } = await newGroup()
    const dani = await claim(slug, id.Dani)
    const put = (votes) => call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes } })
    expect((await put({ [id.Dani]: 5 })).body.error).toBe('cannot_rate_self')
    expect((await put({ [id.Avi]: 6 })).body.error).toBe('invalid_rating')
    expect((await put({ [id.Avi]: 2.5 })).body.error).toBe('invalid_rating')
    expect((await put({ 'not-a-uuid': 3 })).body.error).toBe('invalid_player_id')
    expect((await call('PUT', `/groups/${slug}/votes`, { body: { votes: { [id.Avi]: 3 } } })).status).toBe(403)
  })

  it('ignores votes for players in another group', async () => {
    const a = await newGroup()
    const b = await newGroup()
    const dani = await claim(a.slug, a.id.Dani)
    const res = await call('PUT', `/groups/${a.slug}/votes`, { player: dani, body: { votes: { [b.id.Moshe]: 5 } } })
    expect(res.status).toBe(200)
    const bView = (await call('GET', `/groups/${b.slug}`, { admin: b.admin })).body
    expect(bView.players.find((p) => p.name === 'Moshe').voteCount).toBe(0)
  })

  it('the database itself rejects cross-group and self votes', async () => {
    const a = await newGroup()
    const b = await newGroup()
    const [{ id: groupA }] = await db.query('SELECT id FROM groups WHERE slug = $1', [a.slug])
    await expect(
      db.query('INSERT INTO votes (group_id, rater_id, ratee_id, rating) VALUES ($1, $2, $3, 3)', [groupA, a.id.Dani, b.id.Moshe])
    ).rejects.toThrow(/foreign key/)
    await expect(
      db.query('INSERT INTO votes (group_id, rater_id, ratee_id, rating) VALUES ($1, $2, $2, 3)', [groupA, a.id.Dani])
    ).rejects.toThrow(/check constraint/)
  })

  it('votes from deactivated players stop counting', async () => {
    const { slug, admin, id } = await newGroup()
    const dani = await claim(slug, id.Dani)
    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: 5 } } })
    await call('PATCH', `/groups/${slug}/players/${id.Dani}`, { admin, body: { active: false } })
    const moshe = (await call('GET', `/groups/${slug}`, { admin })).body.players.find((p) => p.name === 'Moshe')
    expect(moshe).toMatchObject({ rating: 3, voteCount: 0 })
  })

  it('admin reset frees the name and deletes the votes cast under it', async () => {
    const { slug, admin, id } = await newGroup()
    const dani = await claim(slug, id.Dani)
    await call('PUT', `/groups/${slug}/votes`, { player: dani, body: { votes: { [id.Moshe]: 5 } } })

    expect((await call('DELETE', `/groups/${slug}/players/${id.Dani}/claim`, { admin })).status).toBe(200)
    const after = (await call('GET', `/groups/${slug}`, { player: dani })).body
    expect(after.me).toBeNull() // old link no longer works
    const adminView = (await call('GET', `/groups/${slug}`, { admin })).body
    expect(adminView.players.find((p) => p.name === 'Moshe').voteCount).toBe(0)
    await claim(slug, id.Dani) // name is free again
  })
})

describe('team rules', () => {
  const nine = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((name, i) => ({ name, rating: 5 - i * 0.5 }))
  const addRule = (slug, admin, kind, playerIds) => call('POST', `/groups/${slug}/rules`, { admin, body: { kind, playerIds } })
  const teamOfName = (teams) => new Map(teams.flatMap((t, i) => t.players.map((p) => [p.name, i])))

  it('are applied for everyone but visible only to the admin', async () => {
    const { slug, admin, id } = await newGroup(nine)
    expect((await addRule(slug, admin, 'together', [id.A, id.B])).status).toBe(201)
    expect((await addRule(slug, admin, 'apart', [id.H, id.I])).status).toBe(201)

    const rules = (await call('GET', `/groups/${slug}`, { admin })).body.rules
    expect(rules.map((r) => r.kind)).toEqual(['together', 'apart'])
    expect(rules[0].playerIds.sort()).toEqual([id.A, id.B].sort())
    expect((await call('GET', `/groups/${slug}`)).body).not.toHaveProperty('rules')

    for (let run = 0; run < 5; run++) {
      const res = await call('POST', `/groups/${slug}/teams`, { body: { playerIds: Object.values(id) } })
      expect(res.status).toBe(200)
      expect(res.body).not.toHaveProperty('spreadWithoutRules')
      const where = teamOfName(res.body.teams)
      expect(where.get('A')).toBe(where.get('B'))
      expect(where.get('H')).not.toBe(where.get('I'))
    }

    // The admin sees what the rules cost: A+B (the two strongest) together.
    const adminRes = (await call('POST', `/groups/${slug}/teams`, { admin, body: { playerIds: Object.values(id) } })).body
    expect(adminRes.spreadWithoutRules).toBe(0)
    const sums = adminRes.teams.map((t) => t.sum)
    expect(Math.max(...sums) - Math.min(...sums)).toBeGreaterThan(0)
  })

  it('rules with absent players apply to whoever came', async () => {
    const { slug, admin, id } = await newGroup(nine)
    await addRule(slug, admin, 'together', [id.A, id.B, id.C])
    const res = await call('POST', `/groups/${slug}/teams`, { body: { playerIds: [id.A, id.B, id.D, id.E, id.F, id.G] } })
    const where = teamOfName(res.body.teams)
    expect(where.get('A')).toBe(where.get('B'))
  })

  it('a guest can come as a player\'s plus one, for this game only', async () => {
    const { slug, admin, id } = await newGroup(nine)
    await addRule(slug, admin, 'together', [id.A, id.B])
    const tonight = [id.A, id.B, id.C, id.D, id.E, id.F, id.G, id.H]
    for (let run = 0; run < 5; run++) {
      const res = await call('POST', `/groups/${slug}/teams`, {
        body: { playerIds: tonight, guests: [{ name: 'Friend', rating: 1, with: id.H }, { name: 'Pal', rating: 2, with: id.A }] },
      })
      expect(res.status).toBe(200)
      const where = teamOfName(res.body.teams)
      expect(where.get('Friend')).toBe(where.get('H'))
      expect(where.get('Pal')).toBe(where.get('A')) // joins the saved A+B rule
      expect(where.get('Pal')).toBe(where.get('B'))
    }
    // Nothing was saved.
    expect((await call('GET', `/groups/${slug}`, { admin })).body.rules).toHaveLength(1)

    // The host has to be playing tonight.
    const absent = await call('POST', `/groups/${slug}/teams`, {
      body: { playerIds: [id.A, id.B, id.C], guests: [{ name: 'Friend', rating: 1, with: id.H }] },
    })
    expect(absent.body.error).toBe('player_not_found')
  })

  it('impossible rules give a clear error', async () => {
    const { slug, admin, id } = await newGroup(nine)
    // A and B must be together and apart at the same time.
    await addRule(slug, admin, 'together', [id.A, id.B])
    await addRule(slug, admin, 'apart', [id.A, id.B])
    const res = await call('POST', `/groups/${slug}/teams`, { body: { playerIds: Object.values(id) } })
    expect(res.status).toBe(422)
    expect(res.body.error).toBe('rules_infeasible')
  })

  it('validates and deletes rules', async () => {
    const { slug, admin, id } = await newGroup(nine)
    const other = await newGroup()
    expect((await addRule(slug, admin, 'sometimes', [id.A, id.B])).body.error).toBe('invalid_rule')
    expect((await addRule(slug, admin, 'together', [id.A])).body.error).toBe('invalid_rule')
    expect((await addRule(slug, admin, 'together', [id.A, id.A])).body.error).toBe('invalid_rule')
    expect((await addRule(slug, admin, 'together', [id.A, id.B, id.C, id.D])).body.error).toBe('invalid_rule') // max 3
    expect((await addRule(slug, admin, 'apart', [id.A, id.B, id.C, id.D])).body.error).toBe('invalid_rule') // > 3 teams
    expect((await addRule(slug, admin, 'together', [id.A, other.id.Dani])).body.error).toBe('player_not_found')
    expect((await addRule(slug, undefined, 'together', [id.A, id.B])).status).toBe(403)

    const { id: ruleId } = (await addRule(slug, admin, 'together', [id.A, id.B])).body
    expect((await call('DELETE', `/groups/${slug}/rules/${ruleId}`)).status).toBe(403)
    expect((await call('DELETE', `/groups/${other.slug}/rules/${ruleId}`, { admin: other.admin })).status).toBe(404)
    expect((await call('DELETE', `/groups/${slug}/rules/${ruleId}`, { admin })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`, { admin })).body.rules).toEqual([])
  })

  it('the database rejects a rule naming a player from another group', async () => {
    const a = await newGroup()
    const b = await newGroup()
    const [{ id: groupA }] = await db.query('SELECT id FROM groups WHERE slug = $1', [a.slug])
    const [{ id: ruleId }] = await db.query(`INSERT INTO rules (group_id, kind) VALUES ($1, 'together') RETURNING id`, [groupA])
    await expect(
      db.query('INSERT INTO rule_players (group_id, rule_id, player_id) VALUES ($1, $2, $3)', [groupA, ruleId, b.id.Moshe])
    ).rejects.toThrow(/foreign key/)
  })
})

describe('sport, number of teams, place', () => {
  const eight = Array.from({ length: 8 }, (_, i) => ({ name: `P${i}`, rating: 2 + i * 0.25 }))

  it('existing-style groups default to football, 3 teams, no place', async () => {
    const { slug } = await newGroup()
    expect((await call('GET', `/groups/${slug}`)).body.group).toMatchObject({ sport: 'football', numTeams: 3, place: null })
  })

  it('a basketball group with 2 teams makes 2 teams', async () => {
    const res = await call('POST', '/groups', { body: { name: 'Hoops', sport: 'basketball', numTeams: 2, players: eight } })
    expect(res.status).toBe(201)
    const { slug } = res.body
    const group = (await call('GET', `/groups/${slug}`)).body
    expect(group.group).toMatchObject({ sport: 'basketball', numTeams: 2 })
    const teams = (await call('POST', `/groups/${slug}/teams`, { body: { playerIds: group.players.map((p) => p.id) } })).body.teams
    expect(teams.map((t) => t.players.length)).toEqual([4, 4])
  })

  it('the admin can change sport, team count and place', async () => {
    const { slug, admin, id } = await newGroup(eight)
    const patch = (body, auth = { admin }) => call('PATCH', `/groups/${slug}`, { ...auth, body })
    expect((await patch({ numTeams: 4 }, {})).status).toBe(403)
    expect((await patch({ sport: 'chess' })).body.error).toBe('invalid_setting')
    expect((await patch({ numTeams: 5 })).body.error).toBe('invalid_setting')
    expect((await patch({})).body.error).toBe('nothing_to_update')

    expect((await patch({ sport: 'volleyball', numTeams: 4, place: '  אולם הספורט ' })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`)).body.group).toMatchObject({ sport: 'volleyball', numTeams: 4, place: 'אולם הספורט' })
    const teams = (await call('POST', `/groups/${slug}/teams`, { body: { playerIds: Object.values(id) } })).body.teams
    expect(teams).toHaveLength(4)

    expect((await patch({ place: '' })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`)).body.group.place).toBeNull()
  })

  it('game time and colour set: defaults, change, validation', async () => {
    const { slug, admin } = await newGroup()
    const patch = (body) => call('PATCH', `/groups/${slug}`, { admin, body })
    expect((await call('GET', `/groups/${slug}`)).body.group).toMatchObject({ gameTime: '20:00', colors: 'classic' })
    expect((await patch({ gameTime: '25:00' })).body.error).toBe('invalid_setting')
    expect((await patch({ gameTime: '9:30' })).body.error).toBe('invalid_setting')
    expect((await patch({ colors: 'rainbow' })).body.error).toBe('invalid_setting')
    expect((await patch({ gameTime: '21:30', colors: 'white' })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`)).body.group).toMatchObject({ gameTime: '21:30', colors: 'white' })
  })

  it('custom colours: one per team, from the palette, no repeats', async () => {
    const { slug, admin } = await newGroup()
    const patch = (body) => call('PATCH', `/groups/${slug}`, { admin, body })
    expect((await patch({ customColors: ['white', 'pink'] })).body.error).toBe('invalid_setting')
    expect((await patch({ customColors: ['white', 'white'] })).body.error).toBe('invalid_setting')
    expect((await patch({ customColors: ['white', 'red', 'black', 'blue', 'green'] })).body.error).toBe('invalid_setting')
    expect((await patch({ colors: 'custom', customColors: ['white', 'red', 'black'] })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`)).body.group).toMatchObject({ colors: 'custom', customColors: ['white', 'red', 'black'] })
  })

  it('apart rules are limited by the team count', async () => {
    const { slug, admin, id } = await newGroup(eight)
    await call('PATCH', `/groups/${slug}`, { admin, body: { numTeams: 2 } })
    const rule = (ids) => call('POST', `/groups/${slug}/rules`, { admin, body: { kind: 'apart', playerIds: ids } })
    expect((await rule([id.P0, id.P1, id.P2])).body.error).toBe('invalid_rule')
    expect((await rule([id.P0, id.P1])).status).toBe(201)
  })
})

describe('variety setting', () => {
  const fifteen = Array.from({ length: 15 }, (_, i) => ({ name: `P${String(i).padStart(2, '0')}`, rating: 4.6 - i * 0.17 }))
  const splitKey = (teams) =>
    teams
      .map((t) => t.players.map((p) => p.name).sort().join(','))
      .sort()
      .join(' | ')

  it('is off by default: the same players always get the same split', async () => {
    const { slug, id } = await newGroup(fifteen)
    expect((await call('GET', `/groups/${slug}`)).body.group.varietyMargin).toBe(0)
    const keys = new Set()
    for (let i = 0; i < 6; i++) {
      keys.add(splitKey((await call('POST', `/groups/${slug}/teams`, { body: { playerIds: Object.values(id) } })).body.teams))
    }
    expect(keys.size).toBe(1)
  })

  it('when the admin turns it on, splits vary but stay within the margin', async () => {
    const { slug, admin, id } = await newGroup(fifteen)
    expect((await call('PATCH', `/groups/${slug}`, { body: { varietyMargin: 0.1 } })).status).toBe(403)
    expect((await call('PATCH', `/groups/${slug}`, { admin, body: { varietyMargin: 2 } })).body.error).toBe('invalid_setting')
    expect((await call('PATCH', `/groups/${slug}`, { admin, body: { varietyMargin: 0.1 } })).status).toBe(200)
    expect((await call('GET', `/groups/${slug}`)).body.group.varietyMargin).toBe(0.1)

    const keys = new Set()
    for (let i = 0; i < 8; i++) {
      const { teams } = (await call('POST', `/groups/${slug}/teams`, { admin, body: { playerIds: Object.values(id) } })).body
      const sums = teams.map((t) => t.sum)
      expect(Math.max(...sums) - Math.min(...sums)).toBeLessThanOrEqual(0.1 + 0.01) // best here is ≤ 0.01
      keys.add(splitKey(teams))
    }
    expect(keys.size).toBeGreaterThan(1)
  })
})

describe('making teams', () => {
  const sixPlayers = [
    { name: 'A', rating: 5 },
    { name: 'B', rating: 4.5 },
    { name: 'C', rating: 3 },
    { name: 'D', rating: 2.5 },
    { name: 'E', rating: 1.5 },
    { name: 'F', rating: 1 },
  ]
  const teamsCall = (slug, body, auth = {}) => call('POST', `/groups/${slug}/teams`, { ...auth, body })

  it('balances on the server and returns names only to non-admins', async () => {
    const { slug, id } = await newGroup(sixPlayers)
    const res = await teamsCall(slug, { playerIds: Object.values(id) })
    expect(res.status).toBe(200)
    expect(res.body.teams).toHaveLength(3)
    expect(res.body.teams.flatMap((t) => t.players.map((p) => p.name)).sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(JSON.stringify(res.body)).not.toMatch(/ranking|sum|rating/)
  })

  it('gives the admin ratings and balanced totals', async () => {
    const { slug, admin, id } = await newGroup(sixPlayers)
    const res = await teamsCall(slug, { playerIds: Object.values(id) }, { admin })
    expect(res.body.teams.map((t) => t.sum).sort()).toEqual([5.5, 6, 6]) // A+F, B+E, C+D: best possible spread is 0.5
    expect(res.body.teams[0].players[0]).toHaveProperty('ranking')
  })

  it('includes guests with the rating the caller gave them', async () => {
    const { slug, admin, id } = await newGroup()
    const res = await teamsCall(slug, { playerIds: [id.Dani, id.Avi], guests: [{ name: 'Guest', rating: 3.75 }] }, { admin })
    expect(res.status).toBe(200)
    const guest = res.body.teams.flatMap((t) => t.players).find((p) => p.name === 'Guest')
    expect(guest.ranking).toBe(3.75)
  })

  it('rejects bad input', async () => {
    const { slug, admin, id } = await newGroup()
    const other = await newGroup()
    expect((await teamsCall(slug, { playerIds: [id.Dani, id.Avi] })).body.error).toBe('invalid_players') // < 3
    expect((await teamsCall(slug, { playerIds: [id.Dani, id.Dani, id.Avi] })).body.error).toBe('invalid_players')
    expect((await teamsCall(slug, { playerIds: [id.Dani, id.Avi, other.id.Moshe] })).body.error).toBe('player_not_found')
    expect((await teamsCall(slug, { playerIds: [id.Dani, id.Avi], guests: [{ name: 'G', rating: 7 }] })).body.error).toBe('invalid_rating')
    expect((await teamsCall(slug, { playerIds: [id.Dani, id.Avi], guests: [{ name: 'G' }] })).body.error).toBe('invalid_rating')

    await call('PATCH', `/groups/${slug}/players/${id.Moshe}`, { admin, body: { active: false } })
    const inactive = await teamsCall(slug, { playerIds: [id.Dani, id.Avi, id.Moshe] })
    expect(inactive.body.error).toBe('player_not_found')
  })
})
