import { useState } from 'react'
import { balanceTeams } from './balance.js'
import { buildWhatsAppMessage, copyToClipboard } from './whatsapp.js'
import './App.css'

const NUM_TEAMS = 3
const TEAM_SIZE_OPTIONS = [4, 5, 6, 7]
const MIN_RANKING = 1
const MAX_RANKING = 5

function makeEmptyPlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${Date.now()}-${i}`,
    name: '',
    ranking: 3,
  }))
}

export default function App() {
  const [stage, setStage] = useState('setup') // 'setup' | 'grid' | 'results'
  const [teamSize, setTeamSize] = useState(5)
  const [totalPlayers, setTotalPlayers] = useState(5 * NUM_TEAMS)
  const [players, setPlayers] = useState([])
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState('')
  const [gameTime, setGameTime] = useState('20:00')
  const [copied, setCopied] = useState(false)

  function selectTeamSize(size) {
    setTeamSize(size)
    setTotalPlayers(size * NUM_TEAMS)
  }

  function startGrid() {
    if (totalPlayers < NUM_TEAMS) {
      setError(`צריך לפחות ${NUM_TEAMS} שחקנים.`)
      return
    }
    setError('')
    setPlayers(makeEmptyPlayers(totalPlayers))
    setStage('grid')
  }

  function updatePlayer(id, field, value) {
    setPlayers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    )
  }

  function createTeams() {
    const missingName = players.some((p) => p.name.trim() === '')
    if (missingName) {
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
    const normalized = players.map((p) => ({
      ...p,
      ranking: Number(p.ranking),
    }))
    setTeams(balanceTeams(normalized, NUM_TEAMS))
    setStage('results')
  }

  function backToSetup() {
    setStage('setup')
    setTeams(null)
  }

  function backToGrid() {
    setStage('grid')
  }

  async function exportToWhatsApp() {
    const message = buildWhatsAppMessage(teams, gameTime)
    const ok = await copyToClipboard(message)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      setError('ההעתקה נכשלה — אפשר להעתיק ידנית מהתיבה למעלה.')
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>⚽ מאזן קבוצות כדורגל</h1>
        <p className="subtitle">
          בנו קבוצות הוגנות על ידי חלוקת השחקנים ל-{NUM_TEAMS} קבוצות
          מאוזנות לפי דירוג.
        </p>
      </header>

      {stage === 'setup' && (
        <section className="card">
          <h2>1. בחרו פורמט</h2>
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
            <label htmlFor="total-players">
              מספר שחקנים כולל ({NUM_TEAMS} קבוצות)
            </label>
            <input
              id="total-players"
              type="number"
              min={NUM_TEAMS}
              value={totalPlayers}
              onChange={(e) => setTotalPlayers(Number(e.target.value))}
            />
          </div>
          <p className="hint">
            ברירת המחדל היא {teamSize} × {NUM_TEAMS} = {teamSize * NUM_TEAMS}.
            שנו את המספר הכולל אם יש עודף או חוסר בשחקנים — הקבוצות יחולקו
            בצורה שווה ככל האפשר.
          </p>

          {error && <p className="error">{error}</p>}

          <button className="primary-btn" onClick={startGrid}>
            הבא: הזנת שחקנים ←
          </button>
        </section>
      )}

      {stage === 'grid' && (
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
                  onChange={(e) =>
                    updatePlayer(p.id, 'name', e.target.value)
                  }
                />
                <input
                  type="number"
                  min={MIN_RANKING}
                  max={MAX_RANKING}
                  step="0.01"
                  value={p.ranking}
                  onChange={(e) =>
                    updatePlayer(p.id, 'ranking', e.target.value)
                  }
                />
              </div>
            ))}
          </div>

          {error && <p className="error">{error}</p>}

          <div className="button-row">
            <button className="secondary-btn" onClick={backToSetup}>
              → חזרה
            </button>
            <button className="primary-btn" onClick={createTeams}>
              יצירת קבוצות
            </button>
          </div>
        </section>
      )}

      {stage === 'results' && teams && (
        <section className="card">
          <h2>3. קבוצות מאוזנות</h2>
          <div className="teams-grid">
            {teams.map((team, i) => (
              <div className="team-card" key={i}>
                <h3>קבוצה {i + 1}</h3>
                <ul>
                  {team.players.map((p) => (
                    <li key={p.id}>
                      <span>{p.name}</span>
                      <span className="ranking-pill">{p.ranking}</span>
                    </li>
                  ))}
                </ul>
                <div className="team-footer">
                  <span>{team.players.length} שחקנים</span>
                  <span>סה"כ: {team.sum}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="export-section">
            <div className="export-time-row">
              <label htmlFor="game-time">שעת המשחק</label>
              <input
                id="game-time"
                type="text"
                value={gameTime}
                onChange={(e) => setGameTime(e.target.value)}
              />
            </div>
            <textarea
              className="export-preview"
              dir="rtl"
              readOnly
              rows={7 + teams.length}
              value={buildWhatsAppMessage(teams, gameTime)}
            />
            <button className="primary-btn" onClick={exportToWhatsApp}>
              {copied ? '✅ הועתק! אפשר להדביק בוואטסאפ' : '📋 ייצוא לוואטסאפ'}
            </button>
          </div>

          {error && <p className="error">{error}</p>}

          <div className="button-row">
            <button className="secondary-btn" onClick={backToGrid}>
              → עריכת שחקנים
            </button>
            <button className="secondary-btn" onClick={backToSetup}>
              התחלה מחדש
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
