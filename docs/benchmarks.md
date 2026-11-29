# Balancer benchmarks

3 teams, 300 random rosters per row, seed 20261130, Node v20.19.0.
Spread = strongest team total − weakest team total (lower is better).
"Optimal %" counts rosters where the strategy matched the proven optimum.
Times are cumulative (exact includes the greedy + swap seed).

| Ratings | Format | Players | Mean spread greedy / swaps / exact | Max spread greedy / swaps / exact | Optimal % greedy / swaps | Proven optimal | Mean ms greedy / swaps / exact | p95 ms exact | Max B&B nodes |
|---|---|---|---|---|---|---|---|---|---|
| peer averages (2 dp) | 4×4 | 12 | 0.49 / 0.11 / 0.05 | 1.55 / 0.57 / 0.22 | 1% / 36% | 300/300 | 0.013 / 0.056 / 0.436 | 1.06 | 2,629 |
| peer averages (2 dp) | 5×5 | 15 | 0.47 / 0.07 / 0.01 | 1.75 / 0.27 / 0.08 | 1% / 11% | 300/300 | 0.009 / 0.025 / 2.044 | 6.88 | 27,865 |
| peer averages (2 dp) | 6×6 | 18 | 0.45 / 0.04 / 0.01 | 1.48 / 0.28 / 0.02 | 0% / 14% | 300/300 | 0.008 / 0.034 / 4.200 | 15.49 | 340,524 |
| peer averages (2 dp) | 7×7 | 21 | 0.44 / 0.03 / 0.01 | 1.45 / 0.16 / 0.01 | 0% / 25% | 300/300 | 0.011 / 0.051 / 6.002 | 19.94 | 986,704 |
| integers 1–5 | 4×4 | 12 | 0.74 / 0.66 / 0.66 | 2.00 / 2.00 / 2.00 | 96% / 100% | 300/300 | 0.005 / 0.010 / 0.021 | 0.04 | 570 |
| integers 1–5 | 5×5 | 15 | 0.76 / 0.66 / 0.66 | 2.00 / 2.00 / 2.00 | 93% / 100% | 300/300 | 0.005 / 0.011 / 0.041 | 0.03 | 13,301 |
| integers 1–5 | 6×6 | 18 | 0.70 / 0.63 / 0.63 | 2.00 / 1.00 / 1.00 | 97% / 100% | 300/300 | 0.005 / 0.014 / 0.021 | 0.03 | 0 |
| integers 1–5 | 7×7 | 21 | 0.69 / 0.66 / 0.66 | 2.00 / 1.00 / 1.00 | 98% / 100% | 300/300 | 0.004 / 0.011 / 0.016 | 0.02 | 0 |
