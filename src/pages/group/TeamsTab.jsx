// Pick who showed up tonight (plus one-off guests), then balance. Balancing
// runs on the server: non-admins never receive anyone's rating.
import { useState } from 'react'
import { teamCapacities } from '../../balance.js'
import { api, errorMessage } from '../../api.js'
import { sportOf } from '../../sports.js'
import TeamsResult from '../../components/TeamsResult.jsx'
import PasteList from '../../components/PasteList.jsx'

let guestSeq = 0
const guestKey = () => `guest-${++guestSeq}`

export default function TeamsTab({ slug, players, group }) {
  const numTeams = group.numTeams
  const variety = group.varietyMargin > 0
  const [selected, setSelected] = useState(() => new Set())
  const [guests, setGuests] = useState([])
  const [guestName, setGuestName] = useState('')
  const [guestRating, setGuestRating] = useState('3')
  const [guestWith, setGuestWith] = useState('')
  const [teams, setTeams] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const chosen = players.filter((p) => selected.has(p.id))
  const poolSize = chosen.length + guests.length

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
    // with: the player who brought them; they'll be on the same team tonight.
    const host = chosen.find((p) => String(p.id) === guestWith)
    setGuests((g) => [...g, { key: guestKey(), name: `${name} (אורח)`, rating, with: host?.id ?? null }])
    setGuestName('')
    setGuestWith('')
    setError('')
  }

  // Pasting a list replaces tonight's selection; guests added by an earlier
  // paste are replaced too, ones typed by hand are kept.
  function applyPasted(ids, plusOnes) {
    setSelected(new Set(ids))
    setGuests((g) => [...g.filter((x) => !x.fromPaste), ...plusOnes.map((p) => ({ ...p, key: guestKey(), fromPaste: true }))])
    setError('')
  }
  const pickPasted = (id) => setSelected((prev) => new Set(prev).add(id))
  const unpickPasted = (id) =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  const addPastedGuest = (guest) => setGuests((g) => [...g, { ...guest, key: guestKey(), fromPaste: true }])
  const updateGuest = (key, change) => setGuests((all) => all.map((g) => (g.key === key ? { ...g, ...change } : g)))

  // A plus-one only counts while their host is still ticked.
  const hostOf = (guest) => chosen.find((p) => p.id === guest.with)

  async function generate() {
    const bad = guests.find((g) => !(Number(g.rating) >= 1 && Number(g.rating) <= 5))
    if (bad) return setError(`דירוג אורח בין 1 ל-5 (${bad.name}).`)
    setBusy(true)
    setError('')
    try {
      const res = await api.makeTeams(
        slug,
        chosen.map((p) => p.id),
        guests.map((g) => ({ name: g.name, rating: Number(g.rating), ...(hostOf(g) && { with: g.with }) }))
      )
      setTeams(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (teams) {
    return (
      <section className="card">
        <h2>הכוחות להיום</h2>
        <TeamsResult
          teams={teams.teams}
          spreadWithoutRules={teams.spreadWithoutRules}
          emoji={sportOf(group.sport).emoji}
          defaultPlace={group.place}
          defaultTime={group.gameTime}
          colors={group.colors}
          customColors={group.customColors}
        >
          <button className="secondary-btn" onClick={() => setTeams(null)}>
            → חזרה לבחירת שחקנים
          </button>
          {variety && (
            <button className="secondary-btn" disabled={busy} onClick={generate}>
              {busy ? 'מחלק…' : '🔀 חלוקה אחרת'}
            </button>
          )}
        </TeamsResult>
        {error && <p className="error">{error}</p>}
      </section>
    )
  }

  const caps = teamCapacities(poolSize, numTeams).filter((c) => c > 0)

  return (
    <section className="card stack">
      <h2>מי מגיע היום?</h2>
      <p className="hint">
        סמנו את מי שהגיע ולחצו "יצירת קבוצות". המערכת מחלקת ל-{numTeams} קבוצות מאוזנות ככל האפשר לפי הדירוגים.
      </p>
      <div className="row-actions">
        <button className="secondary-btn small" onClick={() => setSelected(new Set(players.map((p) => p.id)))}>
          בחירת כולם
        </button>
        <button className="secondary-btn small" onClick={() => setSelected(new Set())}>
          ניקוי
        </button>
      </div>

      {players.length > 0 && <PasteList slug={slug} players={players} onApply={applyPasted} onPick={pickPasted} onUnpick={unpickPasted} onGuest={addPastedGuest} />}

      {players.length === 0 && <p className="hint">אין עדיין שחקנים בקבוצה. מנהל הקבוצה יכול להוסיף אותם בלשונית "ניהול".</p>}

      <div className="check-list">
        {players.map((p) => (
          <label key={p.id} className={`check-item ${selected.has(p.id) ? 'on' : ''}`}>
            <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
            <span className="check-name">{p.name}</span>
          </label>
        ))}
        {guests.map((g) => (
          <div key={g.key} className="check-item on guest-item">
            <button className="icon-btn" aria-label={`הסרת ${g.name}`} onClick={() => setGuests((all) => all.filter((x) => x.key !== g.key))}>
              ✕
            </button>
            <span className="check-name">{g.name}</span>
            <div className="guest-controls">
              <input
                type="number"
                min="1"
                max="5"
                step="0.01"
                value={g.rating}
                onChange={(e) => updateGuest(g.key, { rating: e.target.value })}
                aria-label={`דירוג ${g.name}`}
              />
              <select
                className={hostOf(g) ? 'linked' : ''}
                value={hostOf(g) ? String(g.with) : ''}
                onChange={(e) => updateGuest(g.key, { with: chosen.find((p) => String(p.id) === e.target.value)?.id ?? null })}
                aria-label={`${g.name} באותה קבוצה עם`}
              >
                <option value="">🤝 באותה קבוצה עם…</option>
                {chosen.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    🤝 עם {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </div>

      <form className="guest-row" onSubmit={addGuest}>
        <input type="text" placeholder="אורח חד-פעמי" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
        <input type="number" min="1" max="5" step="0.01" value={guestRating} onChange={(e) => setGuestRating(e.target.value)} aria-label="דירוג אורח" />
        <select value={guestWith} onChange={(e) => setGuestWith(e.target.value)} aria-label="באותה קבוצה עם">
          <option value="">🤝 באותה קבוצה עם… (לא חובה)</option>
          {chosen.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
        <button className="secondary-btn small">הוספה</button>
      </form>
      {guests.length === 0 && (
        <p className="hint">אורח שמגיע עם מישהו? בחרו את החבר שלו, והם ישחקו באותה קבוצה (רק במשחק הזה).</p>
      )}

      <p className="hint">
        נבחרו {poolSize} שחקנים{poolSize >= numTeams && ` → ${numTeams} קבוצות של ${caps.join(' / ')}`}
      </p>
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={poolSize < numTeams || busy} onClick={generate}>
        {busy ? 'מחלק…' : 'יצירת קבוצות'}
      </button>
    </section>
  )
}
