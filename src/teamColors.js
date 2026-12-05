// Team colours (bibs). A group uses one of the preset sets, or 'custom' with
// a colour picked per team. Team 1 gets the first colour, and so on (up to 4
// teams). The server validates keys against these lists too.
export const PALETTE = {
  green: { name: 'ירוק', emoji: '🟢' },
  blue: { name: 'כחול', emoji: '🔵' },
  red: { name: 'אדום', emoji: '🔴' },
  yellow: { name: 'צהוב', emoji: '🟡' },
  white: { name: 'לבן', emoji: '⚪' },
  orange: { name: 'כתום', emoji: '🟠' },
  black: { name: 'שחור', emoji: '⚫' },
  purple: { name: 'סגול', emoji: '🟣' },
  brown: { name: 'חום', emoji: '🟤' },
}

export const COLOR_SETS = {
  classic: ['green', 'blue', 'red', 'yellow'],
  white: ['white', 'blue', 'orange', 'black'],
}
export const DEFAULT_COLORS = 'classic'
export const CUSTOM = 'custom'
export const MAX_TEAMS_COLORS = 4

/**
 * The 4 colours (as {name, emoji}) for a group's setting. A custom list
 * shorter than 4 (e.g. picked when the group had 2 teams) is topped up with
 * classic colours it doesn't already use.
 */
export function colorsOf(key, custom) {
  let keys = COLOR_SETS[key] ?? COLOR_SETS[DEFAULT_COLORS]
  if (key === CUSTOM && Array.isArray(custom) && custom.length > 0) {
    const fill = Object.keys(PALETTE).filter((c) => !custom.includes(c))
    keys = [...custom, ...fill].slice(0, MAX_TEAMS_COLORS)
  }
  return keys.map((k) => PALETTE[k])
}

/** "🟢 ירוק · 🔵 כחול · 🔴 אדום" — the first n colours, for pickers. */
export const describeColors = (key, n, custom) =>
  colorsOf(key, custom)
    .slice(0, n)
    .map((c) => `${c.emoji} ${c.name}`)
    .join(' · ')

export const DEFAULT_GAME_TIME = '20:00'
export const GAME_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
