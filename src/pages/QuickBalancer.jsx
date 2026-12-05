// The original one-off flow: pick a format, type names + ratings, get teams.
// Nothing is saved.
import { useState } from 'react'
import { balanceTeams, shuffleTeams } from '../balance.js'
import { DEFAULT_NUM_TEAMS, DEFAULT_SPORT, sportOf } from '../sports.js'
import TeamsResult from '../components/TeamsResult.jsx'
import OptionChips, { sportOptions, teamCountOptions } from '../components/OptionChips.jsx'

const TEAM_SIZE_OPTIONS = [3, 4, 5, 6, 7]
const MIN_RANKING = 1
const MAX_RANKING = 5

function makeEmptyPlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${Date.now()}-${i}`,
    name: '',
    ranking: 3,
  }))
}

export default function QuickBalancer() {
  const [stage, setStage] = useState('setup') // 'setup' | 'grid' | 'results'
  const [sport, setSport] = useState(DEFAULT_SPORT)
  const [numTeams, setNumTeams] = useState(DEFAULT_NUM_TEAMS)
  const [teamSize, setTeamSize] = useState(5)
  const [totalPlayers, setTotalPlayers] = useState(5 * DEFAULT_NUM_TEAMS)
  const [players, setPlayers] = useState([])
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState('')

  function selectTeamSize(size) {
    setTeamSize(size)
    setTotalPlayers(size * numTeams)
  }

  function selectNumTeams(n) {
    setNumTeams(n)
    setTotalPlayers(teamSize * n)
  }

  function startGrid() {
    if (totalPlayers < numTeams) {
      setError(`צריך לפחות ${numTeams} שחקנים.`)
      return
    }
    setError('')
    setPlayers(makeEmptyPlayers(totalPlayers))
    setStage('grid')
  }

  function updatePlayer(id, field, value) {
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)))
  }

  function createTeams() {
    if (players.some((p) => p.name.trim() === '')) {
      setError('לכל שחקן צריך להיות שם.')
      return
    }
    const invalidRanking = players.some((p) => {
      const n = Number(p.ranking)
      return p.ranking === '' || Number.isNaN(n) || n < MIN_RANKING || n > MAX_RANKING
    })
    if (invalidRanking) {
      setError(`לכל שחקן צריך דירוג בין ${MIN_RANKING} ל-${MAX_RANKING}.`)
      return
    }
    setError('')
    setTeams(shuffleTeams(balanceTeams(players.map((p) => ({ ...p, ranking: Number(p.ranking) })), numTeams)))
    setStage('results')
  }

  if (stage === 'setup') {
    return (
      <section className="card">
        <h2>1. בחרו פורמט</h2>
        <div className="field">
          <span>ענף</span>
          <OptionChips options={sportOptions} value={sport} onChange={setSport} label="ענף" />
        </div>
        <div className="field">
          <span>מספר קבוצות</span>
          <OptionChips options={teamCountOptions} value={numTeams} onChange={selectNumTeams} label="מספר קבוצות" />
        </div>
        <span className="field-label">שחקנים בכל קבוצה</span>
        <div className="size-options">
          {TEAM_SIZE_OPTIONS.map((size) => (
            <button
              key={size}
              className={`size-btn ${teamSize === size ? 'active' : ''}`}
              onClick={() => selectTeamSize(size)}
            >
              {size}×{size}
            </button>
          ))}
        </div>

        <div className="total-players-row">
          <label htmlFor="total-players">מספר שחקנים כולל ({numTeams} קבוצות)</label>
          <input
            id="total-players"
            type="number"
            min={numTeams}
            value={totalPlayers}
            onChange={(e) => setTotalPlayers(Number(e.target.value))}
          />
        </div>
        <p className="hint">
          ברירת המחדל היא {teamSize} × {numTeams} = {teamSize * numTeams}. שנו את המספר הכולל אם יש
          עודף או חוסר בשחקנים — הקבוצות יחולקו בצורה שווה ככל האפשר.
        </p>

        {error && <p className="error">{error}</p>}

        <button className="primary-btn" onClick={startGrid}>
          הבא: הזנת שחקנים ←
        </button>
      </section>
    )
  }

  if (stage === 'grid') {
    return (
      <section className="card">
        <h2>2. הזינו שחקנים ודירוגים</h2>
        <p className="hint">
          סולם הדירוג הוא בין {MIN_RANKING} ל-{MAX_RANKING}.
        </p>

        <div className="grid-table">
          <div className="grid-row grid-header">
            <span>#</span>
            <span>שם</span>
            <span>דירוג</span>
          </div>
          {players.map((p, idx) => (
            <div className="grid-row" key={p.id}>
              <span className="row-index">{idx + 1}</span>
              <input
                type="text"
                placeholder="שם השחקן"
                value={p.name}
                onChange={(e) => updatePlayer(p.id, 'name', e.target.value)}
              />
              <input
                type="number"
                min={MIN_RANKING}
                max={MAX_RANKING}
                step="0.01"
                value={p.ranking}
                onChange={(e) => updatePlayer(p.id, 'ranking', e.target.value)}
              />
            </div>
          ))}
        </div>

        {error && <p className="error">{error}</p>}

        <div className="button-row">
          <button className="secondary-btn" onClick={() => setStage('setup')}>
            → חזרה
          </button>
          <button className="primary-btn" onClick={createTeams}>
            יצירת קבוצות
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="card">
      <h2>3. קבוצות מאוזנות</h2>
      <TeamsResult teams={teams} emoji={sportOf(sport).emoji}>
        <button className="secondary-btn" onClick={() => setStage('grid')}>
          → עריכת שחקנים
        </button>
        <button className="secondary-btn" onClick={() => setStage('setup')}>
          התחלה מחדש
        </button>
      </TeamsResult>
    </section>
  )
}
