// Greedy "longest processing time" assignment: sort players by ranking
// descending, then repeatedly hand the next player to whichever team
// (that still has room) currently has the lowest total ranking sum.
// This keeps each team's total as close as possible without the
// combinatorial cost of trying every grouping.
export function balanceTeams(players, numTeams) {
  const n = players.length
  const base = Math.floor(n / numTeams)
  const remainder = n % numTeams
  const capacities = Array.from({ length: numTeams }, (_, i) =>
    i < remainder ? base + 1 : base
  )

  const teams = Array.from({ length: numTeams }, () => ({
    players: [],
    sum: 0,
  }))

  const sorted = [...players].sort((a, b) => b.ranking - a.ranking)

  for (const player of sorted) {
    let best = null
    for (let i = 0; i < numTeams; i++) {
      if (teams[i].players.length >= capacities[i]) continue
      if (best === null || teams[i].sum < teams[best].sum) best = i
    }
    teams[best].players.push(player)
    teams[best].sum += player.ranking
  }

  return teams
}
