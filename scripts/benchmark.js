// Compares the three balancing strategies on random, reproducible rosters.
//   npm run bench            → print markdown table
//   npm run bench -- --write → also save to docs/benchmarks.md
import { writeFileSync, mkdirSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { exactAssign, greedyAssign, improveBySwaps, spread } from '../src/balance.js'

const NUM_TEAMS = 3
const TEAM_SIZES = [4, 5, 6, 7]
const TRIALS = 300
const SEED = 20261130

// mulberry32 — small seeded PRNG so every run sees the same rosters.
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Box–Muller normal sample.
const normal = (rand, mean, sd) =>
  mean + sd * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())

const DISTRIBUTIONS = {
  // What the group actually produces: averages of peer rankings, 2 decimals.
  'peer averages (2 dp)': (rand) =>
    Math.round(Math.min(5, Math.max(1, normal(rand, 3, 0.8))) * 100) / 100,
  // Whole-number rankings: many ties → perfect splits are common.
  'integers 1–5': (rand) => 1 + Math.floor(rand() * 5),
}

const time = (fn) => {
  const start = performance.now()
  const value = fn()
  return [value, performance.now() - start]
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]
const f2 = (x) => x.toFixed(2)
const f3 = (x) => x.toFixed(3)

const rows = []
for (const [distName, sample] of Object.entries(DISTRIBUTIONS)) {
  for (const size of TEAM_SIZES) {
    const rand = rng(SEED + size)
    const n = size * NUM_TEAMS
    const r = { g: [], s: [], e: [], tg: [], ts: [], te: [], nodes: [], gOpt: 0, sOpt: 0, proven: 0 }

    for (let trial = 0; trial < TRIALS; trial++) {
      const players = Array.from({ length: n }, (_, i) => ({ id: i, ranking: sample(rand) }))
      const [g, tg] = time(() => greedyAssign(players, NUM_TEAMS))
      const [s, ts] = time(() => improveBySwaps(g))
      const [e, te] = time(() => exactAssign(players, NUM_TEAMS, { initial: s }))

      const sg = spread(g)
      const ss = spread(s)
      const se = spread(e.teams)
      r.g.push(sg); r.s.push(ss); r.e.push(se)
      r.tg.push(tg); r.ts.push(tg + ts); r.te.push(tg + ts + te)
      r.nodes.push(e.nodes)
      if (e.optimal) {
        r.proven++
        if (sg === se) r.gOpt++
        if (ss === se) r.sOpt++
      }
    }
    rows.push({ distName, size, n, ...r })
  }
}

const lines = [
  `# Balancer benchmarks`,
  ``,
  `${NUM_TEAMS} teams, ${TRIALS} random rosters per row, seed ${SEED}, Node ${process.version}.`,
  `Spread = strongest team total − weakest team total (lower is better).`,
  `"Optimal %" counts rosters where the strategy matched the proven optimum.`,
  `Times are cumulative (exact includes the greedy + swap seed).`,
  ``,
  `| Ratings | Format | Players | Mean spread greedy / swaps / exact | Max spread greedy / swaps / exact | Optimal % greedy / swaps | Proven optimal | Mean ms greedy / swaps / exact | p95 ms exact | Max B&B nodes |`,
  `|---|---|---|---|---|---|---|---|---|---|`,
]
for (const r of rows) {
  const proven = r.proven || 1
  lines.push(
    `| ${r.distName} | ${r.size}×${r.size} | ${r.n} ` +
      `| ${f2(mean(r.g))} / ${f2(mean(r.s))} / ${f2(mean(r.e))} ` +
      `| ${f2(Math.max(...r.g))} / ${f2(Math.max(...r.s))} / ${f2(Math.max(...r.e))} ` +
      `| ${Math.round((100 * r.gOpt) / proven)}% / ${Math.round((100 * r.sOpt) / proven)}% ` +
      `| ${r.proven}/${TRIALS} ` +
      `| ${f3(mean(r.tg))} / ${f3(mean(r.ts))} / ${f3(mean(r.te))} ` +
      `| ${f2(pct(r.te, 0.95))} | ${Math.max(...r.nodes).toLocaleString('en-US')} |`
  )
}
const report = lines.join('\n') + '\n'
console.log(report)

if (process.argv.includes('--write')) {
  mkdirSync(new URL('../docs/', import.meta.url), { recursive: true })
  writeFileSync(new URL('../docs/benchmarks.md', import.meta.url), report)
  console.log('Wrote docs/benchmarks.md')
}
