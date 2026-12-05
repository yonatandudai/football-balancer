# Balancing algorithm — design notes

## Problem
Split N players (each with a peer-average ranking 1.00–5.00) into 3 teams whose
sizes differ by at most 1, so that the team totals are as close as possible.

This is **multiway number partitioning with cardinality constraints**. Its
decision version is NP-complete, so no known algorithm is fast for every input,
but real inputs here are small (12–21 players).

**Objective:** minimise *spread* = strongest team total − weakest team total.
I chose spread over variance because it's what players notice ("their team is
1.5 points stronger"). Local search uses sum of squares as a tie-breaker so it
can still make progress when the spread is flat.

## Strategies (src/balance.js)
| Strategy | Idea | Cost |
|---|---|---|
| Greedy LPT | Strongest player first, always to the weakest team with room | O(n log n) |
| + Swap local search | Best-improvement 1-for-1 swaps between teams until none helps. Swaps keep sizes fixed, so the constraint can't break | O(n²) per pass |
| Exact branch & bound | DFS over "which team gets the next-strongest player", seeded with the swap result, node budget 2M | Exponential worst case |

The UI calls `balanceTeams`, which runs all three. If the budget runs out, it
returns the best split found so far (never worse than the seed) and reports
`optimal: false`.

## Correctness
- Rankings are converted to integer hundredths, so totals are exact (no `10.299999`).
- Property-based tests (fast-check) on random rosters check, for every strategy:
  each player appears exactly once, team sizes differ by ≤ 1, totals are correct,
  and quality is ordered (swaps ≤ greedy, exact ≤ swaps).
- The exact solver is checked against an independent brute-force oracle on
  rosters of up to 10 players.

## Optimization history (21 players, 7×7, 300 seeded rosters)
| Step | Peer averages: mean / p95 ms | Integers: mean / p95 ms | Proven optimal |
|---|---|---|---|
| B&B with basic bound (current max − best possible min) + symmetry breaking | 687 / 1393 | 433 / 1198 | 107/300 and 268/300 |
| + average-based bound + stop at floor (0 or 0.01) | 7.5 / 24 | 417 / 1267 | 300/300 and 274/300 |
| + gcd granularity (all totals are multiples of the rankings' gcd) | 6.4 / 21 | 0.03 / 0.04 | 300/300 and 300/300 |

Key insight: once you know the smallest possible step between totals, you know
the best possible answer in advance. Whole-number rankings hit that floor almost
immediately, so the search often doesn't run at all.

## Results (see docs/benchmarks.md)
- Greedy alone is optimal on ~1% of decimal-ranking rosters (mean spread 0.44–0.49).
- Swaps cut the mean spread about 10× (to 0.03–0.11) for ~0.05 ms.
- Exact gets it to ≈ 0.01 (the floor) in a few ms.

## Rules: together / apart (constrainedAssign)
The admin can require that some players play **together** (same team) or
**apart** (all on different teams). A rule applies to whichever of its players
showed up.

- **Together → blocks.** Union-find merges overlapping together-rules, so each
  group becomes one block with a combined rating and a size > 1. The search
  assigns blocks instead of players, which turns the problem into partitioning
  with item sizes, closer to bin packing.
- **Apart → a conflict check** when a block joins a team (a per-team count for
  each apart rule).
- **Bound** stays valid: a team can gain at most the `room` strongest remaining
  *individual* players, whatever the blocks are.
- **Symmetry**: two teams are interchangeable only if they also hold members of
  the same apart rules, so that goes into the symmetry key.
- **Seed**: greedy over blocks, then swaps of same-size blocks that respect the
  apart rules. Without a seed, the worst case on 24 players was over 1 s.
  With it: 6 ms median, 88 ms p95, 220 ms max (200 rosters, 24 players, a
  4-player together rule + a 3-player apart rule). The rule-free solver's max
  on the same rosters is 99 ms.
- **Ordering**: biggest blocks first (hardest to place). Measured against
  strongest-first and strongest-per-player-first; size-first had the best tail.
- **Impossible rules** (a block bigger than a team, a pair that is both together
  and apart, more apart players than teams, or a packing that can't work) raise
  `RulesInfeasibleError`, which the API returns as a clear 422.
- **Cost is visible to the admin**: the API also returns the best spread
  without rules, so the admin sees what the rules cost.
- **Tested** against a brute-force oracle that enumerates every assignment and
  keeps the ones that obey the rules (300 random cases, including impossible
  ones).

## Variety (variedAssign, optional)
"The best split" has a unique *score* but rarely a unique *split*: equal
ratings swap freely, and many splits are within 0.01–0.05 of the best, which
nobody can feel on the pitch. The exact solver is deterministic, so the same
players got the same teams every week. Variety is an admin setting (off by
default):

1. Solve exactly (with rules) → best spread `b`.
2. Any split with spread ≤ `b + margin` counts as fair (margin 0.05 / 0.10 / 0.20).
3. Run the same branch & bound again, but try teams in random (Fisher–Yates)
   order, prune on "can't get within `b + margin`", and stop at the first fair
   leaf.
4. If that random search runs out of its node budget, return the best split,
   so the result is never less fair than promised.

It's not a uniform sample over all fair splits (the first leaf of a random
dive is biased), but it varies a lot in practice. Measured on 100 rosters × 5
runs: 4–5 different splits out of 5 for 21–24 players, no fallbacks, 1–3 ms
median, 233 ms worst. This is a hybrid of a random-shuffle approach (variety,
no guarantee) and the exact solver (guarantee, no variety).

**Why not an LLM?** This is a constrained optimization problem with an exact
answer. The solver proves the optimum in milliseconds, is deterministic and
testable against brute force, costs nothing per request, and keeps ratings on
our server. An LLM would be slower, cost money, give a different (usually worse)
answer each time, and need the private ratings sent to a third party. Where an
LLM *could* help is input: turning "אבי ועוז תמיד עם אסף" into a structured
rule, with the solver still doing the math.

## Trade-offs / open questions
- **Is exact worth it?** Going from 0.03 to 0.01 is invisible on the pitch. I kept
  it because it's cheap after the optimizations, and it serves as a correctness
  oracle for the heuristics.
- **Worst case:** the hardest benchmark roster needed ~1M nodes. The 2M node
  budget caps runtime at roughly 1–2 s on a laptop. A slow phone would be worse,
  so the next step would be a Web Worker or a time budget instead of a node budget.
- **Not yet modelled:** goalkeepers or positions, and avoiding repeating last
  week's teams. Together/apart rules are done (above); positions would be
  another apart-style constraint, repeats a penalty in the objective.
