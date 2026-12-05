import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import {
  balanceTeams,
  constrainedAssign,
  RulesInfeasibleError,
  variedAssign,
  exactAssign,
  greedyAssign,
  improveBySwaps,
  shuffleTeams,
  spread,
  teamCapacities,
} from './balance.js'

describe('shuffleTeams', () => {
  it('keeps every team intact but loses the strongest-first order', () => {
    const teams = balanceTeams(roster([5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1]), 3)
    let seed = 1
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    let reordered = false
    for (let run = 0; run < 20; run++) {
      const shuffled = shuffleTeams(teams, random)
      const key = (t) => t.players.map((p) => p.id).sort().join()
      expect(shuffled.map(key).sort()).toEqual(teams.map(key).sort())
      expect(shuffled.map((t) => t.sum).sort()).toEqual(teams.map((t) => t.sum).sort())
      const sortedDesc = shuffled.every((t) => t.players.every((p, i) => i === 0 || t.players[i - 1].ranking >= p.ranking))
      if (!sortedDesc) reordered = true
    }
    expect(reordered).toBe(true)
  })
})

const roster = (rankings) =>
  rankings.map((ranking, i) => ({ id: `p${i}`, name: `P${i}`, ranking }))

const swapped = (players, k) => improveBySwaps(greedyAssign(players, k))
const exact = (players, k) => exactAssign(players, k).teams

// Reference answer: try every assignment that respects the capacities.
function bruteForceSpread(players, numTeams) {
  const caps = teamCapacities(players.length, numTeams)
  const units = players.map((p) => Math.round(p.ranking * 100))
  const sums = new Array(numTeams).fill(0)
  const counts = new Array(numTeams).fill(0)
  let best = Infinity
  ;(function go(i) {
    if (i === units.length) {
      best = Math.min(best, Math.max(...sums) - Math.min(...sums))
      return
    }
    for (let t = 0; t < numTeams; t++) {
      if (counts[t] === caps[t]) continue
      sums[t] += units[i]
      counts[t]++
      go(i + 1)
      sums[t] -= units[i]
      counts[t]--
    }
  })(0)
  return best / 100
}

// Peer-average rankings: 1.00–5.00 with two decimals.
const rankingArb = fc.integer({ min: 100, max: 500 }).map((u) => u / 100)
const caseArb = (maxPlayers) =>
  fc.record({
    numTeams: fc.integer({ min: 2, max: 4 }),
    rankings: fc.array(rankingArb, { minLength: 0, maxLength: maxPlayers }),
  })

const strategies = {
  greedy: greedyAssign,
  'greedy + swaps': swapped,
  exact,
  balanceTeams,
}

describe('teamCapacities', () => {
  it('splits players as evenly as possible', () => {
    expect(teamCapacities(15, 3)).toEqual([5, 5, 5])
    expect(teamCapacities(16, 3)).toEqual([6, 5, 5])
    expect(teamCapacities(2, 3)).toEqual([1, 1, 0])
  })
})

describe.each(Object.entries(strategies))('%s — invariants', (_, assign) => {
  it('assigns every player exactly once, sizes differ by ≤ 1, sums are correct', () => {
    fc.assert(
      fc.property(caseArb(15), ({ numTeams, rankings }) => {
        const players = roster(rankings)
        const teams = assign(players, numTeams)

        expect(teams).toHaveLength(numTeams)
        const ids = teams.flatMap((t) => t.players.map((p) => p.id)).sort()
        expect(ids).toEqual(players.map((p) => p.id).sort())

        const sizes = teams.map((t) => t.players.length)
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)

        for (const t of teams) {
          const expected = t.players.reduce((a, p) => a + Math.round(p.ranking * 100), 0) / 100
          expect(t.sum).toBe(expected)
        }
      }),
      { numRuns: 200 }
    )
  })
})

describe('quality ordering', () => {
  it('swaps never make greedy worse, exact never worse than swaps', () => {
    fc.assert(
      fc.property(caseArb(15), ({ numTeams, rankings }) => {
        const players = roster(rankings)
        const g = spread(greedyAssign(players, numTeams))
        const s = spread(swapped(players, numTeams))
        const e = spread(exact(players, numTeams))
        expect(s).toBeLessThanOrEqual(g)
        expect(e).toBeLessThanOrEqual(s)
      }),
      { numRuns: 200 }
    )
  })

  it('exact matches brute force and reports optimal on small rosters', () => {
    fc.assert(
      fc.property(caseArb(10), ({ numTeams, rankings }) => {
        const players = roster(rankings)
        const result = exactAssign(players, numTeams)
        expect(result.optimal).toBe(true)
        expect(spread(result.teams)).toBe(bruteForceSpread(players, numTeams))
      }),
      { numRuns: 150 }
    )
  })
})

// Reference with rules: every capacity-respecting assignment, keep those that
// obey the rules. null = no valid split.
function bruteForceWithRules(players, numTeams, { together = [], apart = [] }) {
  const caps = teamCapacities(players.length, numTeams)
  const team = new Array(players.length)
  const counts = new Array(numTeams).fill(0)
  const pos = new Map(players.map((p, i) => [p.id, i]))
  const present = (g) => g.filter((id) => pos.has(id)).map((id) => pos.get(id))
  const ok = () =>
    together.every((g) => new Set(present(g).map((i) => team[i])).size <= 1) &&
    apart.every((g) => {
      const ts = present(g).map((i) => team[i])
      return new Set(ts).size === ts.length
    })
  let best = null
  ;(function go(i) {
    if (i === players.length) {
      if (!ok()) return
      const sums = new Array(numTeams).fill(0)
      players.forEach((p, j) => (sums[team[j]] += Math.round(p.ranking * 100)))
      const s = Math.max(...sums) - Math.min(...sums)
      if (best === null || s < best) best = s
      return
    }
    for (let t = 0; t < numTeams; t++) {
      if (counts[t] === caps[t]) continue
      team[i] = t
      counts[t]++
      go(i + 1)
      counts[t]--
    }
  })(0)
  return best === null ? null : best / 100
}

const teamOf = (teams) => new Map(teams.flatMap((t, i) => t.players.map((p) => [p.id, i])))

describe('rules (together / apart)', () => {
  // Rules may mention ids that aren't playing tonight (p20+).
  const idArb = fc.integer({ min: 0, max: 11 }).map((i) => `p${i}`)
  const ruleArb = fc.uniqueArray(idArb, { minLength: 2, maxLength: 3 })
  const rulesCaseArb = fc.record({
    numTeams: fc.integer({ min: 2, max: 3 }),
    rankings: fc.array(rankingArb, { minLength: 2, maxLength: 9 }),
    together: fc.array(ruleArb, { maxLength: 2 }),
    apart: fc.array(ruleArb, { maxLength: 2 }),
  })

  it('matches brute force: same best spread, or both find it impossible', () => {
    fc.assert(
      fc.property(rulesCaseArb, ({ numTeams, rankings, together, apart }) => {
        const players = roster(rankings)
        const expected = bruteForceWithRules(players, numTeams, { together, apart })
        if (expected === null) {
          expect(() => constrainedAssign(players, numTeams, { together, apart })).toThrow(RulesInfeasibleError)
          return
        }
        const { teams, optimal } = constrainedAssign(players, numTeams, { together, apart })
        expect(optimal).toBe(true)
        expect(spread(teams)).toBe(expected)

        const where = teamOf(teams)
        for (const g of together) expect(new Set(g.filter((id) => where.has(id)).map((id) => where.get(id))).size).toBeLessThanOrEqual(1)
        for (const g of apart) {
          const ts = g.filter((id) => where.has(id)).map((id) => where.get(id))
          expect(new Set(ts).size).toBe(ts.length)
        }
        const sizes = teams.map((t) => t.players.length)
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
        expect([...where.keys()].sort()).toEqual(players.map((p) => p.id).sort())
      }),
      { numRuns: 300 }
    )
  })

  it('keeps a trio together and two stars apart in a full 15-player game', () => {
    const players = roster([4.6, 4.3, 4.1, 3.9, 3.8, 3.6, 3.5, 3.3, 3.2, 3.0, 2.9, 2.7, 2.5, 2.3, 2.1])
    const rules = { together: [['p0', 'p1', 'p14']], apart: [['p2', 'p3']] }
    const { teams, optimal } = constrainedAssign(players, 3, rules)
    const where = teamOf(teams)
    expect(where.get('p0')).toBe(where.get('p1'))
    expect(where.get('p1')).toBe(where.get('p14'))
    expect(where.get('p2')).not.toBe(where.get('p3'))
    expect(optimal).toBe(true)
  })

  it('reports impossible rules', () => {
    const players = roster([3, 3, 3, 3, 3, 3])
    // 3 together but teams of 2
    expect(() => constrainedAssign(players, 3, { together: [['p0', 'p1', 'p2']] })).toThrow(RulesInfeasibleError)
    // together and apart at the same time
    expect(() => constrainedAssign(players, 3, { together: [['p0', 'p1']], apart: [['p0', 'p1']] })).toThrow(RulesInfeasibleError)
    // 4 players apart but only 3 teams
    expect(() => constrainedAssign(players, 3, { apart: [['p0', 'p1', 'p2', 'p3']] })).toThrow(RulesInfeasibleError)
  })

  it('ignores rules whose players are absent, and no rules = plain exact', () => {
    const players = roster([5, 1.5, 3, 2.5, 4, 4, 4, 3.5, 1])
    const r = constrainedAssign(players, 3, { together: [['p0', 'x-absent']], apart: [['y', 'z']] })
    expect(spread(r.teams)).toBe(0)
  })
})

describe('variety mode', () => {
  const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647
  const splitKey = (teams) =>
    teams
      .map((t) => t.players.map((p) => p.id).sort().join(','))
      .sort()
      .join(' | ')

  it('stays within best + margin, keeps the rules, places everyone', () => {
    fc.assert(
      fc.property(
        fc.record({
          rankings: fc.array(rankingArb, { minLength: 3, maxLength: 12 }),
          margin: fc.constantFrom(0, 0.05, 0.1, 0.3),
          seed: fc.integer({ min: 1, max: 1e9 }),
        }),
        ({ rankings, margin, seed }) => {
          const players = roster(rankings)
          const rules = { together: [['p0', 'p1']], apart: [['p2', 'p3']] }
          let best
          try {
            best = spread(constrainedAssign(players, 3, rules).teams)
          } catch (e) {
            expect(e).toBeInstanceOf(RulesInfeasibleError)
            return
          }
          const { teams } = variedAssign(players, 3, { rules, margin, random: seeded(seed) })
          expect(spread(teams)).toBeLessThanOrEqual(best + margin + 1e-9)
          const where = teamOf(teams)
          if (where.has('p1')) expect(where.get('p0')).toBe(where.get('p1'))
          if (where.has('p3')) expect(where.get('p2')).not.toBe(where.get('p3'))
          expect([...where.keys()].sort()).toEqual(players.map((p) => p.id).sort())
          const sizes = teams.map((t) => t.players.length)
          expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
        }
      ),
      { numRuns: 300 }
    )
  })

  it('gives different splits run to run (default mode never does)', () => {
    const players = roster([4.6, 4.3, 4.1, 3.9, 3.8, 3.6, 3.5, 3.3, 3.2, 3.0, 2.9, 2.7, 2.5, 2.3, 2.1])
    const random = seeded(42)
    const varied = new Set(Array.from({ length: 30 }, () => splitKey(variedAssign(players, 3, { margin: 0.1, random }).teams)))
    const fixed = new Set(Array.from({ length: 30 }, () => splitKey(balanceTeams(players, 3))))
    expect(varied.size).toBeGreaterThan(10)
    expect(fixed.size).toBe(1)
  })

  it('with margin 0 it still rotates between equally good splits (equal ratings)', () => {
    const players = roster([4, 4, 3, 3, 2, 2])
    const random = seeded(7)
    const splits = new Set(Array.from({ length: 30 }, () => splitKey(variedAssign(players, 3, { margin: 0, random }).teams)))
    for (const key of splits) expect(key.split(' | ')).toHaveLength(3)
    expect(splits.size).toBeGreaterThan(1)
  })
})

describe('known cases', () => {
  it('swaps fix a greedy mistake', () => {
    const players = roster([4, 3, 5, 5, 1, 3, 5, 4, 4])
    expect(spread(greedyAssign(players, 3))).toBe(2)
    expect(spread(swapped(players, 3))).toBe(1)
  })

  it('exact finds a perfect split that local search misses', () => {
    const players = roster([5, 1.5, 3, 2.5, 4, 4, 4, 3.5, 1])
    expect(spread(swapped(players, 3))).toBe(1)
    const result = exactAssign(players, 3)
    expect(result.optimal).toBe(true)
    expect(spread(result.teams)).toBe(0)
    expect(result.teams.map((t) => t.sum)).toEqual([9.5, 9.5, 9.5])
  })

  it('totals have no floating-point noise', () => {
    const teams = balanceTeams(roster([0.1, 0.2, 0.3, 0.1, 0.2, 0.3]), 3)
    for (const t of teams) expect(t.sum).toBeCloseTo(0.4, 10)
    expect(teams.map((t) => t.sum)).toEqual([0.4, 0.4, 0.4])
  })

  it('falls back to the best known split when the node budget runs out', () => {
    const players = roster([4.37, 2.11, 3.98, 1.45, 4.82, 3.33, 2.76, 3.01, 4.05, 1.9, 2.5, 3.67])
    const seed = swapped(players, 3)
    const result = exactAssign(players, 3, { nodeLimit: 5 })
    expect(result.optimal).toBe(false)
    expect(spread(result.teams)).toBeLessThanOrEqual(spread(seed))
  })

  it('handles more teams than players and an empty roster', () => {
    expect(balanceTeams(roster([3, 4]), 3).map((t) => t.players.length)).toEqual([1, 1, 0])
    expect(balanceTeams([], 3)).toEqual([
      { players: [], sum: 0 },
      { players: [], sum: 0 },
      { players: [], sum: 0 },
    ])
  })
})
