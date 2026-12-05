const TEAM_EXPORT_LABELS = [
  { color: 'ירוק', emoji: '🟢' },
  { color: 'כחול', emoji: '🔵' },
  { color: 'אדום', emoji: '🔴' },
  { color: 'צהוב', emoji: '🟡' },
]

/** place: venue name, written after "ב" (e.g. "גולבול" → "בגולבול"); optional. */
export function buildWhatsAppMessage(teams, gameTime, { emoji = '⚽', place = null } = {}) {
  const header = `כוחות להיום ב-${gameTime}${place ? ` ב${place}` : ''} ${emoji}🔥`
  const teamBlocks = teams.map((team, i) => {
    const label = TEAM_EXPORT_LABELS[i] ?? TEAM_EXPORT_LABELS[TEAM_EXPORT_LABELS.length - 1]
    const title = `קבוצה ${i + 1}- ${label.color}${label.emoji}:`
    const names = team.players.map((p) => p.name).join('\n')
    return `${title}\n${names}`
  })
  return [header, ...teamBlocks].join('\n\n')
}

export async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // fall through to legacy fallback below
    }
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(textarea)
  return ok
}
