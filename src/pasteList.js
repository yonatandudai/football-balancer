// Match a list pasted from WhatsApp ("1) גיא ל", "2) עוז ✅", "3) אבי +1",
// "4) חבר של עמרי") to the group's players, so the admin doesn't tick 15
// names by hand.
//
// Each line is cleaned (numbering, emoji, *bold*, parentheses, punctuation)
// and matched against every player; the best tier wins:
//   0  a nickname remembered from an earlier paste ("מיני" → "רום מיני")
//   1  exact name
//   2  whole words, in order: "דוד" → "דוד ביטון", "מיני" → "רום מיני"
//   3  word-by-word prefix: "גיא ל" → "גיא לוריא"
//   4-5  tiers 1-2 again, ignoring spelling that differs only in ו / י
//        and final letters: "עמרי" → "עומרי"
// If several players share the best tier, the line is "ambiguous" and the
// user picks. A waiting-list heading ("ממתינים") ends the list.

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

// Hebrew spelling is loose: עמרי / עומרי, גונדה / גונדא. Drop ו and י after
// the first letter, unify final letters, quotes and a trailing ה/א.
const FINALS = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' }
export function looseWord(w) {
  const s = w.replace(/['"]/g, '').replace(/[ךםןףץ]/g, (c) => FINALS[c])
  return (s[0] ?? '') + s.slice(1).replace(/[וי]/g, '').replace(/ה$/, 'א')
}

const WAITING = /^(רשימת )?(ממתינים|ממתינות|מזמינים|המתנה|רשימת המתנה|מחכים|ספסל|waiting( list)?)$/
const FRIEND_OF = /^(ה?חבר[הת]?|ה?אורח[ת]?|פלוס)( של)? (.+)$/

const BIDI = /[‎‏‪-‮⁦-⁩]/g
const EMOJI = /[\p{Extended_Pictographic}️‍]/gu

// "16) גיא לוריא ✅ (אולי) +1" → { name: "גיא לוריא", display, plusOne: true }
// Returns null for lines to skip, { waiting: true } for a waiting-list heading.
export function cleanLine(line) {
  let s = line.replace(BIDI, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').trim()
  const plusOne = /(^|\s)\+\s*1\b/.test(s)
  s = s
    .replace(/(^|\s)\+\s*1\b/g, ' ')
    .replace(/^\s*[-*•·]?\s*\d{1,3}\s*[.):\-]?\s*/, '') // leading "16." / "16)" / "- 16 -"
    .replace(/^[-*•·]\s*/, '')
  const name = normalizeName(s)
  if (WAITING.test(name)) return { waiting: true }
  // No letters: an empty slot ("14."). Digits left after the numbering: a
  // header like "סגל לראשון ב19:00", not a name.
  if (!/\p{L}/u.test(name) || /\d/.test(name) || name.length > MAX_LINE) return null
  const display = s.replace(EMOJI, '').replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim()
  const friend = name.match(FRIEND_OF)
  if (friend) return { name: friend[3], display, plusOne: true, friendOnly: true }
  return { name, display, plusOne }
}

const words = (s) => s.split(' ').filter(Boolean)

// Are `part` whole words appearing in order, back to back, inside `whole`?
function containsRun(whole, part) {
  for (let i = 0; i + part.length <= whole.length; i++) {
    if (part.every((w, j) => whole[i + j] === w)) return true
  }
  return false
}

function tierOf(line, cand) {
  if (line.text === cand.text) return 1
  if (containsRun(cand.words, line.words)) return 2
  if (line.words.length <= cand.words.length && line.words.every((w, i) => cand.words[i].startsWith(w))) return 3
  if (line.loose.join(' ') === cand.loose.join(' ')) return 4
  if (containsRun(cand.loose, line.loose)) return 5
  return Infinity
}

const shape = (text) => {
  const w = words(text)
  return { text, words: w, loose: w.map(looseWord) }
}

// aliases: { [normalized line]: playerId }, remembered from earlier pastes.
export function matchList(text, players, aliases = {}) {
  const roster = players.map((p) => ({ player: p, ...shape(normalizeName(p.name)) }))
  const byId = new Map(players.map((p) => [p.id, p]))
  const result = { matched: [], ambiguous: [], unknown: [] }
  const seen = new Set()

  for (const raw of text.split(/\r?\n/)) {
    const line = cleanLine(raw)
    if (!line) continue
    if (line.waiting) break

    const entry = { line: raw.replace(BIDI, '').trim(), key: line.name, display: line.display, plusOne: line.plusOne, friendOnly: !!line.friendOnly }
    let hits = []
    const alias = byId.get(aliases[line.name])
    if (alias) {
      hits = [alias]
      entry.viaAlias = true
    } else {
      const ln = shape(line.name)
      let best = Infinity
      for (const cand of roster) {
        const t = tierOf(ln, cand)
        if (t < best) [best, hits] = [t, [cand.player]]
        else if (t === best && t < Infinity) hits.push(cand.player)
      }
    }

    if (hits.length === 1) {
      const player = hits[0]
      // Listed twice: ignore, unless this line is "חבר של X" for someone
      // already listed, which only adds the guest.
      if (seen.has(player.id) && !line.friendOnly) continue
      seen.add(player.id)
      result.matched.push({ ...entry, player })
    } else if (hits.length > 1) {
      result.ambiguous.push({ ...entry, candidates: hits })
    } else {
      result.unknown.push({ ...entry, name: line.display })
    }
  }
  return result
}
