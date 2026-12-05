// Thin client for /api. Tokens arrive once in a link's #fragment (fragments
// are never sent to servers or written to access logs), get moved into
// localStorage, and are stripped from the address bar so a screenshot of the
// page doesn't leak them.

const memory = new Map() // fallback when storage is blocked (private mode etc.)

function storageGet(key) {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}
function storageSet(key, value) {
  if (value == null) memory.delete(key)
  else memory.set(key, value)
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // memory fallback already updated
  }
}

export const tokens = {
  get: (slug, kind) => storageGet(`fb:${slug}:${kind}`),
  set: (slug, kind, value) => storageSet(`fb:${slug}:${kind}`, value),
}

/** Remember groups this browser has opened, for the home page. */
export const recentGroups = {
  list() {
    try {
      return JSON.parse(storageGet('fb:groups') ?? '[]')
    } catch {
      return []
    }
  },
  remember(slug, name) {
    const rest = recentGroups.list().filter((g) => g.slug !== slug)
    storageSet('fb:groups', JSON.stringify([{ slug, name }, ...rest].slice(0, 10)))
  },
}

export function absorbTokensFromHash(slug) {
  const params = new URLSearchParams(window.location.hash.slice(1))
  if (params.has('admin')) tokens.set(slug, 'admin', params.get('admin'))
  if (params.has('me')) tokens.set(slug, 'player', params.get('me'))
  if (params.has('admin') || params.has('me')) {
    history.replaceState(null, '', window.location.pathname + window.location.search)
  }
}

const origin = () => window.location.origin
export const links = {
  group: (slug) => `${origin()}/g/${slug}`,
  admin: (slug, token) => `${origin()}/g/${slug}#admin=${token}`,
  personal: (slug, token) => `${origin()}/g/${slug}#me=${token}`,
}

export class ApiError extends Error {
  constructor(code, status) {
    super(code)
    this.code = code
    this.status = status
  }
}

const MESSAGES = {
  already_claimed: 'מישהו כבר בחר את השם הזה. אם זו טעות — פנו למנהל הקבוצה.',
  already_identified: 'כבר בחרתם שם בדפדפן הזה.',
  duplicate_name: 'יש כבר שחקן בשם הזה.',
  invalid_rating: 'דירוג לא תקין — מספר בין 1 ל-5.',
  invalid_name: 'שם לא תקין (עד 40 תווים).',
  group_not_found: 'הקבוצה לא נמצאה. בדקו את הקישור.',
  admin_only: 'רק מנהל הקבוצה יכול לעשות את זה.',
  player_only: 'צריך לבחור קודם מי אתם.',
  network: 'אין חיבור לשרת. נסו שוב.',
  rules_infeasible: 'אי אפשר לחלק את מי שנבחר לפי החוקים של הקבוצה (למשל יותר מדי שחקנים שחייבים להיות ביחד). מנהל הקבוצה יכול לשנות את החוקים בלשונית "ניהול".',
  invalid_rule: 'חוק לא תקין: "ביחד" — 2 עד 6 שחקנים, "בנפרד" — 2 או 3 שחקנים.',
  too_many_rules: 'הגעתם למספר המקסימלי של חוקים.',
  invalid_setting: 'ערך לא תקין.',
}
export const errorMessage = (err) => MESSAGES[err?.code] ?? 'משהו השתבש, נסו שוב.'

async function request(method, path, { slug, body } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (slug) {
    const admin = tokens.get(slug, 'admin')
    const player = tokens.get(slug, 'player')
    if (admin) headers['x-admin-token'] = admin
    if (player) headers['x-player-token'] = player
  }
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('network', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? 'internal', res.status)
  return data
}

const g = (slug) => `/groups/${encodeURIComponent(slug)}`

export const api = {
  createGroup: (name, players) => request('POST', '/groups', { body: { name, players } }),
  getGroup: (slug) => request('GET', g(slug), { slug }),
  addPlayers: (slug, players) => request('POST', `${g(slug)}/players`, { slug, body: { players } }),
  updatePlayer: (slug, id, patch) => request('PATCH', `${g(slug)}/players/${id}`, { slug, body: patch }),
  claim: (slug, id) => request('POST', `${g(slug)}/players/${id}/claim`, { slug }),
  resetClaim: (slug, id) => request('DELETE', `${g(slug)}/players/${id}/claim`, { slug }),
  saveVotes: (slug, votes) => request('PUT', `${g(slug)}/votes`, { slug, body: { votes } }),
  updateGroup: (slug, patch) => request('PATCH', g(slug), { slug, body: patch }),
  addRule: (slug, kind, playerIds) => request('POST', `${g(slug)}/rules`, { slug, body: { kind, playerIds } }),
  deleteRule: (slug, id) => request('DELETE', `${g(slug)}/rules/${id}`, { slug }),
  makeTeams: (slug, playerIds, guests) => request('POST', `${g(slug)}/teams`, { slug, body: { playerIds, guests } }),
}
