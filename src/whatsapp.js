const TEAM_EXPORT_LABELS = [
  { color: 'ירוק', emoji: '🔵' },
  { color: 'כחול', emoji: '🔵' },
  { color: 'אדום', emoji: '🟠' },
]

export function buildWhatsAppMessage(teams, gameTime) {
  const header = `כוחות להיום ב-${gameTime} בגולבול ⚽🔥`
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
