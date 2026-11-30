// Parses a pasted roster, one player per line, rating optional:
//   יוסי כהן 4.25      דני, 3.5      Avi<TAB>4      מוטי
// Names can contain spaces, so only a *trailing* number is a rating.
export function parseRoster(text) {
  const players = []
  const errors = []
  const seen = new Set()

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    const m = line.match(/^(.*?)[\s,;:\t-]+(\d+(?:[.,]\d{1,2})?)$/)
    const name = (m ? m[1] : line).trim().replace(/\s+/g, ' ')
    const rating = m ? Number(m[2].replace(',', '.')) : null

    if (!name || name.length > 40) {
      errors.push({ line: i + 1, text: raw, reason: 'name' })
    } else if (rating !== null && (rating < 1 || rating > 5)) {
      errors.push({ line: i + 1, text: raw, reason: 'rating' })
    } else if (seen.has(name.toLowerCase())) {
      errors.push({ line: i + 1, text: raw, reason: 'duplicate' })
    } else {
      seen.add(name.toLowerCase())
      players.push({ name, rating })
    }
  })
  return { players, errors }
}
