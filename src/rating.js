// A player's rating = imported baseline blended with peer votes.
//
// The baseline counts as `baselineWeight` virtual votes (a Bayesian-style
// prior). With weight 5: no votes → baseline; 5 votes → halfway; 20 votes →
// 80% peer opinion. That stops one early vote from swinging a rating while
// still letting the group's view take over over time.
export const DEFAULT_RATING = 3
export const MIN_VOTE = 1
export const MAX_VOTE = 5

export function blendedRating({ baseline, voteSum, voteCount, baselineWeight }) {
  if (baseline == null) {
    return voteCount > 0 ? round2(voteSum / voteCount) : DEFAULT_RATING
  }
  const w = baselineWeight
  if (w + voteCount === 0) return round2(baseline)
  return round2((baseline * w + voteSum) / (w + voteCount))
}

const round2 = (x) => Math.round(x * 100) / 100
