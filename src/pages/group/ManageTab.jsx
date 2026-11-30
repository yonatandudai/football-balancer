// Admin only: share links, import/add players, edit baselines, reset claims.
import { useState } from 'react'
import { api, errorMessage, links, tokens } from '../../api.js'
import { parseRoster } from '../../importParser.js'
import { LinkBox } from '../../components/CopyButton.jsx'

function ImportPlayers({ slug, reload }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const parsed = parseRoster(text)

  async function submit(e) {
    e.preventDefault()
    if (parsed.errors.length) return setError(`שורה ${parsed.errors[0].line} לא תקינה.`)
    if (!parsed.players.length) return
    setBusy(true)
    try {
      await api.addPlayers(slug, parsed.players)
      setText('')
      setError('')
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h3>הוספה / ייבוא שחקנים</h3>
      <p className="hint">שורה לכל שחקן, דירוג נוכחי בסוף השורה (לא חובה). שם שכבר קיים יעודכן.</p>
      <textarea rows={5} value={text} placeholder={'יוסי כהן 4.25\nדני'} onChange={(e) => setText(e.target.value)} />
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={busy || !parsed.players.length}>
        {parsed.players.length ? `הוספת ${parsed.players.length} שחקנים` : 'הוספה'}
      </button>
    </form>
  )
}

function PlayerRow({ slug, player, reload, onError }) {
  const [baseline, setBaseline] = useState(player.baseline ?? '')

  async function run(fn) {
    try {
      await fn()
      onError('')
      await reload()
    } catch (err) {
      onError(errorMessage(err))
    }
  }

  function saveBaseline() {
    const value = baseline === '' ? null : Number(baseline)
    if (value === player.baseline) return
    run(() => api.updatePlayer(slug, player.id, { rating: value }))
  }

  function resetClaim() {
    if (!window.confirm(`לאפס את הבחירה של "${player.name}"? הקישור האישי הישן יפסיק לעבוד והדירוגים שנתן יימחקו.`)) return
    run(() => api.resetClaim(slug, player.id))
  }

  return (
    <div className={`manage-row ${player.active ? '' : 'inactive'}`}>
      <span className="check-name">{player.name}</span>
      <input
        type="number"
        min="1"
        max="5"
        step="0.01"
        placeholder="—"
        aria-label={`דירוג בסיס של ${player.name}`}
        value={baseline}
        onChange={(e) => setBaseline(e.target.value)}
        onBlur={saveBaseline}
      />
      <span className="muted">
        {player.rating} · {player.voteCount} הצבעות
      </span>
      <label className="inline-check">
        <input
          type="checkbox"
          checked={player.active}
          onChange={(e) => run(() => api.updatePlayer(slug, player.id, { active: e.target.checked }))}
        />
        פעיל
      </label>
      {player.claimed ? (
        <button className="secondary-btn small" onClick={resetClaim}>
          איפוס בחירה
        </button>
      ) : (
        <span className="muted">לא נבחר</span>
      )}
    </div>
  )
}

export default function ManageTab({ slug, data, reload }) {
  const [error, setError] = useState('')

  return (
    <section className="card stack">
      <h2>ניהול הקבוצה</h2>
      <LinkBox
        title="קישור לקבוצה — לשלוח בוואטסאפ"
        link={links.group(slug)}
        warning="כל מי שיש לו את הקישור יכול לראות את הרשימה ולבחור שם שעוד לא נבחר."
      />
      <LinkBox
        title="קישור מנהל — שמרו לעצמכם"
        link={links.admin(slug, tokens.get(slug, 'admin'))}
        warning="מי שיש לו את הקישור הזה יכול לערוך את הקבוצה. אל תשתפו אותו."
      />

      <ImportPlayers slug={slug} reload={reload} />

      <h3>שחקנים ({data.players.length})</h3>
      <p className="hint">
        דירוג הבסיס (מהשיטה הקיימת) נחשב כמו {data.group.baselineWeight} הצבעות. ככל שמצטברות הצבעות, הדירוג
        מתקרב לממוצע של הקבוצה. שחקן לא פעיל לא מופיע ברשימה, וההצבעות שלו לא נספרות.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="manage-list">
        <div className="manage-row manage-header">
          <span>שם</span>
          <span>בסיס</span>
          <span>דירוג נוכחי</span>
          <span />
          <span />
        </div>
        {data.players.map((p) => (
          <PlayerRow key={`${p.id}:${p.baseline}`} slug={slug} player={p} reload={reload} onError={setError} />
        ))}
      </div>
    </section>
  )
}
