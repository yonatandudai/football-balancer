// Match a list pasted from WhatsApp ("1. גיא ל", "2. עוז ✅", "3. אבי +1")
// to the group's players, so the admin doesn't tick 15 names by hand.
//
// Each line is cleaned (numbering, emoji, parentheses, punctuation) and then
// matched, most specific first:
//   1. exact name
//   2. word-by-word prefix: "גיא ל" → "גיא לוריא", "גיא" → "גיא לוריא"
//      (only if exactly one player fits; several → "ambiguous", the user picks)
// "+1" at the end of a line means the player brings a guest.

const MAX_LINE = 60

export function normalizeName(s) {
  return s
    .normalize('NFKC')
    .replace(/[֑-ׇ]/g, '') // niqqud and cantillation marks
    .replace(/[׳'`´’]/g, "'")
    .replace(/[״"]/g, '"')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'"]+/gu, ' ')
    .trim()
}

// "16. גיא לוריא ✅ (אולי) +1" → { name: "גיא לוריא", plusOne: true }
export function cleanLine(line) {
  let s = line
    .replace(/[‎‏‪-‮⁦-⁩]/g, '') // bidi marks WhatsApp adds
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .trim()
  const plusOne = /(^|\s)\+\s*1\b/.test(s)
  s = s
    .replace(/(^|\s)\+\s*1\b/g, ' ')
    .replace(/^\s*[-*•·]?\s*\d{1,3}\s*[.):\-]?\s*/, '') // leading "16." / "16)" / "- 16 -"
    .replace(/^[-*•·]\s*/, '')
  const name = normalizeName(s)
  // No letters: an empty slot ("14."). Digits left after the numbering: a
  // header like "כדורגל שלישי 20:00", not a name.
  if (!/\p{L}/u.test(name) || /\d/.test(name) || name.length > MAX_LINE) return null
  const display = s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim()
  return { name, display, plusOne }
}

function prefixMatch(lineWords, nameWords) {
  if (lineWords.length > nameWords.length) return false
  return lineWords.every((w, i) => nameWords[i].startsWith(w.replace(/['"]$/, '')))
}

export function matchList(text, players) {
  const roster = players.map((p) => ({ player: p, norm: normalizeName(p.name) }))
  const result = { matched: [], ambiguous: [], unknown: [] }
  const seen = new Set()

  for (const raw of text.split(/\r?\n/)) {
    const line = cleanLine(raw)
    if (!line) continue
    let hits = roster.filter((r) => r.norm === line.name)
    if (hits.length === 0) {
      const words = line.name.split(' ')
      hits = roster.filter((r) => prefixMatch(words, r.norm.split(' ')))
    }
    const entry = { line: raw.trim(), plusOne: line.plusOne }
    if (hits.length === 1) {
      const { player } = hits[0]
      if (seen.has(player.id)) continue // listed twice
      seen.add(player.id)
      result.matched.push({ ...entry, player })
    } else if (hits.length > 1) {
      result.ambiguous.push({ ...entry, candidates: hits.map((h) => h.player) })
    } else {
      result.unknown.push({ ...entry, name: line.display })
    }
  }
  return result
}
