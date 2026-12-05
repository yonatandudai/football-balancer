import { colorsOf } from './teamColors.js'

/**
 * place: venue name, written after "ב" (e.g. "גולבול" → "בגולבול"); optional.
 * colors / customColors: the group's colour setting (src/teamColors.js);
 * team i gets colour i.
 */
export function buildWhatsAppMessage(teams, gameTime, { emoji = '⚽', place = null, colors, customColors } = {}) {
  const palette = colorsOf(colors, customColors)
  const header = `כוחות להיום ב-${gameTime}${place ? ` ב${place}` : ''} ${emoji}🔥`
  const teamBlocks = teams.map((team, i) => {
    const label = palette[i] ?? palette[palette.length - 1]
    const title = `קבוצה ${i + 1}- ${label.name}${label.emoji}:`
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
