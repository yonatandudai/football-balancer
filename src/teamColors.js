// Team colour sets (bibs). The admin picks one per group; team 1 gets the
// first colour, and so on. Four colours each, since a game has up to 4 teams.
// The server validates the key against this list too.
export const COLOR_SETS = {
  classic: [
    { name: 'ירוק', emoji: '🟢' },
    { name: 'כחול', emoji: '🔵' },
    { name: 'אדום', emoji: '🔴' },
    { name: 'צהוב', emoji: '🟡' },
  ],
  white: [
    { name: 'לבן', emoji: '⚪' },
    { name: 'כחול', emoji: '🔵' },
    { name: 'כתום', emoji: '🟠' },
    { name: 'שחור', emoji: '⚫' },
  ],
  red: [
    { name: 'אדום', emoji: '🔴' },
    { name: 'לבן', emoji: '⚪' },
    { name: 'שחור', emoji: '⚫' },
    { name: 'צהוב', emoji: '🟡' },
  ],
  bright: [
    { name: 'צהוב', emoji: '🟡' },
    { name: 'סגול', emoji: '🟣' },
    { name: 'כתום', emoji: '🟠' },
    { name: 'ירוק', emoji: '🟢' },
  ],
}
export const DEFAULT_COLORS = 'classic'

export const colorsOf = (key) => COLOR_SETS[key] ?? COLOR_SETS[DEFAULT_COLORS]

/** "🟢 ירוק · 🔵 כחול · 🔴 אדום" — the first n colours, for pickers. */
export const describeColors = (key, n) =>
  colorsOf(key)
    .slice(0, n)
    .map((c) => `${c.emoji} ${c.name}`)
    .join(' · ')

export const DEFAULT_GAME_TIME = '20:00'
export const GAME_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
