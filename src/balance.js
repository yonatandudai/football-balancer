// Team balancing = multiway number partitioning with cardinality constraints
// (team sizes may differ by at most 1). The decision version is NP-complete,
// so we layer three strategies:
//
//   1. greedyAssign    — LPT heuristic, O(n log n + n·k). Fast, usually close.
//   2. improveBySwaps  — local search: swap players across teams while it
//                        strictly improves the objective.
//   3. exactAssign     — branch & bound seeded with (2); proves optimality for
//                        realistic group sizes, gives up after a node budget.
//
// Objective: minimise the spread (strongest team total − weakest team total),
// which is what players actually perceive. Local search breaks ties by sum of
// squared totals so it can keep making progress when the spread is flat.
//
// Rankings are peer averages with up to 2 decimals. All arithmetic runs on
// integer hundredths so comparisons are exact and totals never print as
// 10.299999999.

const SCALE = 100
const DEFAULT_NODE_LIMIT = 2_000_000

const toUnits = (ranking) => Math.round(Number(ranking) * SCALE)
const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b))
const fromUnits = (units) => units / SCALE

export function teamCapacities(numPlayers, numTeams) {
  const base = Math.floor(numPlayers / numTeams)
  const remainder = numPlayers % numTeams
  return Array.from({ length: numTeams }, (_, i) =>
    i < remainder ? base + 1 : base
  )
}

/** Strongest team total minus weakest team total. */
export function spread(teams) {
  if (teams.length === 0) return 0
  const units = teams.map((t) => sumUnits(t.players))
  return fromUnits(Math.max(...units) - Math.min(...units))
}

function sumUnits(players) {
  return players.reduce((acc, p) => acc + toUnits(p.ranking), 0)
}

function finalize(groups) {
  return groups.map((players) => ({
    players,
    sum: fromUnits(sumUnits(players)),
  }))
}

function sortedByRankingDesc(players) {
  return [...players].sort((a, b) => toUnits(b.ranking) - toUnits(a.ranking))
}

// ---------------------------------------------------------------------------
// 1. Greedy LPT: strongest player first, always to the weakest team with room.
// ---------------------------------------------------------------------------
export function greedyAssign(players, numTeams) {
  const caps = teamCapacities(players.length, numTeams)
  const groups = Array.from({ length: numTeams }, () => [])
  const sums = new Array(numTeams).fill(0)

  for (const player of sortedByRankingDesc(players)) {
    let best = -1
    for (let t = 0; t < numTeams; t++) {
      if (groups[t].length >= caps[t]) continue
      if (best === -1 || sums[t] < sums[best]) best = t
    }
    groups[best].push(player)
    sums[best] += toUnits(player.ranking)
  }
  return finalize(groups)
}

// ---------------------------------------------------------------------------
// 2. Local search: best-improvement 1-for-1 swaps. Swaps keep team sizes
//    fixed, so the size constraint can never be violated.
// ---------------------------------------------------------------------------
function objective(sums) {
  let max = -Infinity
  let min = Infinity
  let squares = 0
  for (const s of sums) {
    if (s > max) max = s
    if (s < min) min = s
    squares += s * s
  }
  return [max - min, squares]
}

const isBetter = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])

export function improveBySwaps(teams) {
  const groups = teams.map((t) => [...t.players])
  const sums = groups.map(sumUnits)
  let current = objective(sums)

  for (;;) {
    let bestMove = null
    let bestScore = current

    for (let a = 0; a < groups.length; a++) {
      for (let b = a + 1; b < groups.length; b++) {
        for (let i = 0; i < groups[a].length; i++) {
          for (let j = 0; j < groups[b].length; j++) {
            const delta =
              toUnits(groups[a][i].ranking) - toUnits(groups[b][j].ranking)
            if (delta === 0) continue
            sums[a] -= delta
            sums[b] += delta
            const score = objective(sums)
            sums[a] += delta
            sums[b] -= delta
            if (isBetter(score, bestScore)) {
              bestScore = score
              bestMove = { a, b, i, j, delta }
            }
          }
        }
      }
    }

    // The objective strictly decreases over a finite state space → terminates.
    if (!bestMove) break
    const { a, b, i, j, delta } = bestMove
    ;[groups[a][i], groups[b][j]] = [groups[b][j], groups[a][i]]
    sums[a] -= delta
    sums[b] += delta
    current = bestScore
  }
  return finalize(groups)
}

// ---------------------------------------------------------------------------
// 3. Exact branch & bound over "which team does the next-strongest player
//    join". Pruning:
//      • lower bound: final spread ≥ (current max total) − min over teams of
//        (current total + best possible fill from the remaining players)
//      • symmetry: never branch into two teams with identical (total, size,
//        capacity) — they lead to mirror-image subtrees
//      • granularity: all totals are multiples of the rankings' gcd, so a
//        branch must be able to beat the best by a whole step, and we stop
//        as soon as the theoretical floor (0 or one step) is reached
//    Returns { teams, optimal, nodes }. optimal=false means the node budget
//    ran out and `teams` is the best split found so far (never worse than the
//    seed).
// ---------------------------------------------------------------------------
export function exactAssign(players, numTeams, options = {}) {
  const nodeLimit = options.nodeLimit ?? DEFAULT_NODE_LIMIT
  const seed = options.initial ?? improveBySwaps(greedyAssign(players, numTeams))

  const sorted = sortedByRankingDesc(players)
  const units = sorted.map((p) => toUnits(p.ranking))
  const n = units.length
  const caps = teamCapacities(n, numTeams)
  const prefix = [0]
  for (const u of units) prefix.push(prefix[prefix.length - 1] + u)

  const sums = new Array(numTeams).fill(0)
  const counts = new Array(numTeams).fill(0)
  const assignment = new Array(n)

  const total = prefix[n]
  const average = total / numTeams
  // Every team total is a multiple of `step` (gcd of all rankings in units),
  // so every spread is too. Hence:
  //   • floor: 0 if the total splits evenly in steps, else one step
  //   • a branch is only worth exploring if it could beat best by ≥ 1 step
  const step = units.reduce(gcd, 0) || 1
  const floor = (total / step) % numTeams === 0 ? 0 : step

  let bestSpread = Math.round(spread(seed) * SCALE)
  let bestAssignment = null
  let nodes = 0
  let aborted = false
  const done = () => bestSpread <= floor || aborted

  // Final max ≥ max(current max, average) and final min ≤ min(best possible
  // fill of any team, average), so their difference bounds the final spread.
  function lowerBound(idx) {
    let curMax = -Infinity
    let minUpper = Infinity
    for (let t = 0; t < numTeams; t++) {
      if (sums[t] > curMax) curMax = sums[t]
      const room = caps[t] - counts[t]
      const upper = sums[t] + prefix[idx + room] - prefix[idx]
      if (upper < minUpper) minUpper = upper
    }
    return Math.max(curMax, average) - Math.min(minUpper, average)
  }

  function dfs(idx) {
    if (done()) return
    if (++nodes > nodeLimit) {
      aborted = true
      return
    }
    if (idx === n) {
      const s = Math.max(...sums) - Math.min(...sums)
      if (s < bestSpread) {
        bestSpread = s
        bestAssignment = [...assignment]
      }
      return
    }
    if (lowerBound(idx) > bestSpread - step) return

    // Weakest team first → good solutions early → tighter pruning sooner.
    const order = [...Array(numTeams).keys()].sort((a, b) => sums[a] - sums[b])
    const tried = []
    for (const t of order) {
      if (counts[t] >= caps[t]) continue
      const key = `${sums[t]}|${counts[t]}|${caps[t]}`
      if (tried.includes(key)) continue
      tried.push(key)

      assignment[idx] = t
      sums[t] += units[idx]
      counts[t]++
      dfs(idx + 1)
      sums[t] -= units[idx]
      counts[t]--
      if (done()) return
    }
  }

  dfs(0)

  let teams = seed
  if (bestAssignment) {
    const groups = Array.from({ length: numTeams }, () => [])
    bestAssignment.forEach((t, idx) => groups[t].push(sorted[idx]))
    teams = finalize(groups)
  }
  return { teams, optimal: !aborted, nodes }
}

/**
 * Random order of teams and of players inside each team. Every strategy above
 * builds teams strongest-first, so the raw order would leak who is rated
 * higher. Totals are unchanged.
 */
export function shuffleTeams(teams, random = Math.random) {
  const shuffle = (list) => {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  return shuffle(teams).map((t) => ({ ...t, players: shuffle(t.players) }))
}

/**
 * Public entry point used by the UI: best split we can find within budget.
 * Returns [{ players, sum }] — same shape as every strategy above.
 */
export function balanceTeams(players, numTeams, options = {}) {
  return exactAssign(players, numTeams, options).teams
}
