// Pick who showed up tonight (plus one-off guests), then balance.
import { useState } from 'react'
import { balanceTeams, teamCapacities } from '../../balance.js'
import { NUM_TEAMS } from '../../constants.js'
import TeamsResult from '../../components/TeamsResult.jsx'

export default function TeamsTab({ players }) {
  const [selected, setSelected] = useState(() => new Set())
  const [guests, setGuests] = useState([])
  const [guestName, setGuestName] = useState('')
  const [guestRating, setGuestRating] = useState('3')
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState('')

  const pool = [
    ...players.filter((p) => selected.has(p.id)).map((p) => ({ id: p.id, name: p.name, ranking: p.rating })),
    ...guests,
  ]

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function addGuest(e) {
    e.preventDefault()
    const name = guestName.trim()
    const rating = Number(guestRating)
    if (!name) return setError('תנו שם לאורח.')
    if (!(rating >= 1 && rating <= 5)) return setError('דירוג אורח בין 1 ל-5.')
    setGuests((g) => [...g, { id: `guest-${Date.now()}`, name: `${name} (אורח)`, ranking: rating }])
    setGuestName('')
    setError('')
  }

  if (teams) {
    return (
      <section className="card">
        <h2>הכוחות להיום</h2>
        <TeamsResult teams={teams}>
          <button className="secondary-btn" onClick={() => setTeams(null)}>
            → חזרה לבחירת שחקנים
          </button>
        </TeamsResult>
      </section>
    )
  }

  const caps = teamCapacities(pool.length, NUM_TEAMS).filter((c) => c > 0)

  return (
    <section className="card stack">
      <h2>מי הגיע היום?</h2>
      <div className="row-actions">
        <button className="secondary-btn small" onClick={() => setSelected(new Set(players.map((p) => p.id)))}>
          בחירת כולם
        </button>
        <button className="secondary-btn small" onClick={() => setSelected(new Set())}>
          ניקוי
        </button>
      </div>

      {players.length === 0 && <p className="hint">אין עדיין שחקנים בקבוצה. מנהל הקבוצה יכול להוסיף אותם בלשונית "ניהול".</p>}

      <div className="check-list">
        {players.map((p) => (
          <label key={p.id} className={`check-item ${selected.has(p.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
            <span className="check-name">{p.name}</span>
            <span className="ranking-pill">{p.rating}</span>
          </label>
        ))}
        {guests.map((g) => (
          <div key={g.id} className="check-item on">
            <button className="icon-btn" aria-label={`הסרת ${g.name}`} onClick={() => setGuests((all) => all.filter((x) => x.id !== g.id))}>
              ✕
            </button>
            <span className="check-name">{g.name}</span>
            <span className="ranking-pill">{g.ranking}</span>
          </div>
        ))}
      </div>

      <form className="guest-row" onSubmit={addGuest}>
        <input type="text" placeholder="אורח חד-פעמי" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
        <input type="number" min="1" max="5" step="0.01" value={guestRating} onChange={(e) => setGuestRating(e.target.value)} aria-label="דירוג אורח" />
        <button className="secondary-btn small">הוספה</button>
      </form>

      <p className="hint">
        נבחרו {pool.length} שחקנים{pool.length >= NUM_TEAMS && ` → ${NUM_TEAMS} קבוצות של ${caps.join(' / ')}`}
      </p>
      {error && <p className="error">{error}</p>}
      <button
        className="primary-btn"
        disabled={pool.length < NUM_TEAMS}
        onClick={() => setTeams(balanceTeams(pool, NUM_TEAMS))}
      >
        יצירת קבוצות
      </button>
    </section>
  )
}
