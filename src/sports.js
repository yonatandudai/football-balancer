// Sports a group can be. Only the label/emoji differ; the balancing is the
// same for any team sport. The server validates against these keys too.
export const SPORTS = {
  football: { label: 'כדורגל', emoji: '⚽' },
  basketball: { label: 'כדורסל', emoji: '🏀' },
  volleyball: { label: 'כדורעף', emoji: '🏐' },
  other: { label: 'אחר', emoji: '🏆' },
}
export const DEFAULT_SPORT = 'football'

export const TEAM_COUNTS = [2, 3, 4]
export const DEFAULT_NUM_TEAMS = 3

export const sportOf = (key) => SPORTS[key] ?? SPORTS.other
