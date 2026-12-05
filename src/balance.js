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

// ---------------------------------------------------------------------------
// 4. Rules set by the admin:
//      together: [[id, id, ...], ...]  these players play on the same team
//      apart:    [[id, id, ...], ...]  these players are on different teams
//    A rule applies to whichever of its players are present tonight.
//
//    "Together" groups are merged (union-find) into blocks: one item with
//    the combined rating and a size > 1. The search then assigns blocks
//    instead of players, which turns the problem into partitioning with item
//    sizes (closer to bin packing). "Apart" rules become a conflict check when
//    a block joins a team. Same branch & bound otherwise:
//      • lower bound: a team can at most gain the strongest `room` remaining
//        individual players, which stays valid with blocks
//      • symmetry: two teams are interchangeable only if they also hold
//        members of the same apart rules
//    No seed: the first dive (weakest team first) usually lands close, and
//    the greedy/swap stages don't understand blocks.
//    Throws RulesInfeasibleError when no split satisfies the rules.
// ---------------------------------------------------------------------------
export class RulesInfeasibleError extends Error {
  constructor() {
    super('rules_infeasible')
    this.code = 'rules_infeasible'
  }
}

export function constrainedAssign(players, numTeams, rules = {}, options = {}) {
  const ids = new Set(players.map((p) => p.id))
  const applies = (g) => new Set(g.filter((id) => ids.has(id))).size >= 2
  const anyRule = [...(rules.together ?? []), ...(rules.apart ?? [])].some(applies)
  if (!anyRule) return exactAssign(players, numTeams, options)
  return searchBlocks(players, numTeams, rules, options)
}

// ---------------------------------------------------------------------------
// 5. Variety (optional, admin setting). The exact solver always returns the
//    same split for the same players, and with ties or near-ties there are
//    many splits nobody could tell apart on the pitch. Variety mode:
//      1. find the best spread (exact, with rules)
//      2. accept anything within best + margin as "fair"
//      3. pick one at random: the same branch & bound, but it tries teams in
//         random order (Fisher–Yates), prunes on "can't get within the
//         margin", and stops at the first fair split
//    If the random search runs out of budget, it falls back to the best split,
//    so the result is never less fair than promised.
// ---------------------------------------------------------------------------
export function variedAssign(players, numTeams, { rules = {}, margin = 0.1, random = Math.random, nodeLimit = 200_000 } = {}) {
  const best = constrainedAssign(players, numTeams, rules)
  const maxUnits = Math.round(spread(best.teams) * SCALE) + Math.round(margin * SCALE)
  const pick = searchBlocks(players, numTeams, rules, { nodeLimit, variety: { maxUnits, random } })
  return pick ?? best
}

function shuffled(list, random) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function searchBlocks(players, numTeams, rules, options) {
  const variety = options.variety
  const index = new Map(players.map((p, i) => [p.id, i]))
  const present = (ids) => [...new Set(ids)].filter((id) => index.has(id)).map((id) => index.get(id))
  const together = (rules.together ?? []).map(present).filter((g) => g.length >= 2)
  const apart = (rules.apart ?? []).map(present).filter((g) => g.length >= 2)

  const nodeLimit = options.nodeLimit ?? DEFAULT_NODE_LIMIT
  const caps = teamCapacities(players.length, numTeams)

  // Union-find over "together" rules → blocks.
  const parent = players.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (const g of together) for (const i of g) parent[find(i)] = find(g[0])
  const members = new Map()
  players.forEach((_, i) => {
    const root = find(i)
    if (!members.has(root)) members.set(root, [])
    members.get(root).push(i)
  })

  const apartOf = players.map(() => [])
  apart.forEach((g, r) => g.forEach((i) => apartOf[i].push(r)))

  const blocks = [...members.values()].map((m) => {
    const rulesHere = m.flatMap((i) => apartOf[i])
    // Two players who must be together AND apart: impossible.
    if (new Set(rulesHere).size !== rulesHere.length) throw new RulesInfeasibleError()
    return { members: m, size: m.length, units: m.reduce((a, i) => a + toUnits(players[i].ranking), 0), apart: rulesHere }
  })
  if (blocks.some((b) => b.size > Math.max(...caps))) throw new RulesInfeasibleError()
  if (apart.some((g) => g.length > numTeams)) throw new RulesInfeasibleError()

  // Biggest blocks first: they are the hardest to place (fail early).
  blocks.sort((a, b) => b.size - a.size || b.units - a.units)

  // topFrom[idx][k] = sum of the k strongest players in blocks idx..end.
  const topFrom = blocks.map((_, idx) => {
    const rest = blocks
      .slice(idx)
      .flatMap((b) => b.members.map((i) => toUnits(players[i].ranking)))
      .sort((a, b) => b - a)
    const prefix = [0]
    for (const u of rest) prefix.push(prefix[prefix.length - 1] + u)
    return prefix
  })
  topFrom.push([0])

  const allUnits = players.map((p) => toUnits(p.ranking))
  const total = allUnits.reduce((a, b) => a + b, 0)
  const average = total / numTeams
  const step = allUnits.reduce(gcd, 0) || 1
  const floor = (total / step) % numTeams === 0 ? 0 : step

  const sums = new Array(numTeams).fill(0)
  const counts = new Array(numTeams).fill(0)
  const apartCount = Array.from({ length: numTeams }, () => new Array(apart.length).fill(0))
  const assignment = new Array(blocks.length)
  let bestSpread = Infinity
  let bestAssignment = null
  let nodes = 0
  let aborted = false
  const done = variety ? () => bestAssignment !== null || aborted : () => bestSpread <= floor || aborted

  function lowerBound(idx) {
    let curMax = -Infinity
    let minUpper = Infinity
    const top = topFrom[idx]
    for (let t = 0; t < numTeams; t++) {
      if (sums[t] > curMax) curMax = sums[t]
      const room = Math.min(caps[t] - counts[t], top.length - 1)
      const upper = sums[t] + top[room]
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
    if (idx === blocks.length) {
      const s = Math.max(...sums) - Math.min(...sums)
      if (variety ? s <= variety.maxUnits : s < bestSpread) {
        bestSpread = s
        bestAssignment = [...assignment]
      }
      return
    }
    if (lowerBound(idx) > (variety ? variety.maxUnits : bestSpread - step)) return

    const block = blocks[idx]
    const teamIds = [...Array(numTeams).keys()]
    const order = variety ? shuffled(teamIds, variety.random) : teamIds.sort((a, b) => sums[a] - sums[b])
    const tried = new Set()
    for (const t of order) {
      if (counts[t] + block.size > caps[t]) continue
      if (block.apart.some((r) => apartCount[t][r] > 0)) continue
      const key = `${sums[t]}|${counts[t]}|${caps[t]}|${apartCount[t].join('')}`
      if (tried.has(key)) continue
      tried.add(key)

      assignment[idx] = t
      sums[t] += block.units
      counts[t] += block.size
      for (const r of block.apart) apartCount[t][r]++
      dfs(idx + 1)
      sums[t] -= block.units
      counts[t] -= block.size
      for (const r of block.apart) apartCount[t][r]--
      if (done()) return
    }
  }

  if (!variety) seedBySwaps()
  dfs(0)
  if (!bestAssignment) {
    if (variety) return null // out of budget: caller falls back to the best split
    throw new RulesInfeasibleError()
  }

  // Seed = greedy over blocks (weakest team that can take it), then swaps of
  // same-size blocks while they lower the spread. A good bound from the very
  // first node is what makes the search fast; without it the worst case on
  // 24 players was over a second.
  function seedBySwaps() {
    const team = new Array(blocks.length)
    const s = new Array(numTeams).fill(0)
    const c = new Array(numTeams).fill(0)
    const a = Array.from({ length: numTeams }, () => new Array(apart.length).fill(0))
    const fits = (b, t) => c[t] + b.size <= caps[t] && b.apart.every((r) => a[t][r] === 0)
    for (let idx = 0; idx < blocks.length; idx++) {
      const b = blocks[idx]
      let best = -1
      for (let t = 0; t < numTeams; t++) if (fits(b, t) && (best === -1 || s[t] < s[best])) best = t
      if (best === -1) return // greedy got stuck; the search will still find a split if one exists
      team[idx] = best
      s[best] += b.units
      c[best] += b.size
      for (const r of b.apart) a[best][r]++
    }

    const swapOk = (x, y) => {
      const bx = blocks[x]
      const by = blocks[y]
      const tx = team[x]
      const ty = team[y]
      // After the swap, neither block may meet a rule-mate in its new team.
      const clash = (b, t, leaving) => b.apart.some((r) => a[t][r] - (leaving.apart.includes(r) ? 1 : 0) > 0)
      return !clash(bx, ty, by) && !clash(by, tx, bx)
    }
    for (;;) {
      let bestMove = null
      let bestScore = objective(s)
      for (let x = 0; x < blocks.length; x++) {
        for (let y = x + 1; y < blocks.length; y++) {
          if (team[x] === team[y] || blocks[x].size !== blocks[y].size) continue
          const delta = blocks[x].units - blocks[y].units
          if (delta === 0 || !swapOk(x, y)) continue
          s[team[x]] -= delta
          s[team[y]] += delta
          const score = objective(s)
          s[team[x]] += delta
          s[team[y]] -= delta
          if (isBetter(score, bestScore)) {
            bestScore = score
            bestMove = [x, y, delta]
          }
        }
      }
      if (!bestMove) break
      const [x, y, delta] = bestMove
      const tx = team[x]
      const ty = team[y]
      s[tx] -= delta
      s[ty] += delta
      for (const r of blocks[x].apart) (a[tx][r]--, a[ty][r]++)
      for (const r of blocks[y].apart) (a[ty][r]--, a[tx][r]++)
      team[x] = ty
      team[y] = tx
    }
    bestSpread = Math.max(...s) - Math.min(...s)
    bestAssignment = team
  }

  const groups = Array.from({ length: numTeams }, () => [])
  bestAssignment.forEach((t, idx) => blocks[idx].members.forEach((i) => groups[t].push(players[i])))
  return { teams: finalize(groups), optimal: !aborted, nodes }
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
 * options.rules  = { together, apart } (see constrainedAssign)
 * options.margin = variety margin in rating points; 0/absent = most balanced
 *                  split, the same every time (see variedAssign)
 */
export function balanceTeams(players, numTeams, options = {}) {
  if (options.margin > 0) {
    return variedAssign(players, numTeams, { rules: options.rules, margin: options.margin, random: options.random }).teams
  }
  return constrainedAssign(players, numTeams, options.rules, options).teams
}
