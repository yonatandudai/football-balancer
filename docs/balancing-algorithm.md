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

## Trade-offs / open questions
- **Is exact worth it?** Going from 0.03 to 0.01 is invisible on the pitch. I kept
  it because it's cheap after the optimizations, and it serves as a correctness
  oracle for the heuristics.
- **Worst case:** the hardest benchmark roster needed ~1M nodes. The 2M node
  budget caps runtime at roughly 1–2 s on a laptop. A slow phone would be worse,
  so the next step would be a Web Worker or a time budget instead of a node budget.
- **Not yet modelled:** goalkeepers or positions, keep-apart / keep-together
  pairs, and avoiding repeating last week's teams. These would become constraints
  in the B&B and penalties in the local search.
