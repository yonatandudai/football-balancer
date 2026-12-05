// Admin only: share links, import/add players, team rules, edit baselines,
// reset claims.
import { useState } from 'react'
import { api, errorMessage, links, tokens } from '../../api.js'
import { parseRoster } from '../../importParser.js'
import { LinkBox } from '../../components/CopyButton.jsx'
import OptionChips, { sportOptions, teamCountOptions } from '../../components/OptionChips.jsx'
import { COLOR_SETS, CUSTOM, PALETTE, colorsOf, describeColors } from '../../teamColors.js'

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

// Shows until the group is up and running (players added, a few have rated).
function FirstSteps({ data }) {
  const steps = [
    [data.players.length > 0, 'מוסיפים שחקנים (למטה, ב"הוספה / ייבוא שחקנים")'],
    [data.players.some((p) => p.claimed), 'שולחים לקבוצת הוואטסאפ את "הקישור לקבוצה" — כל שחקן בוחר את השם שלו'],
    [data.players.filter((p) => p.voteCount > 0).length >= 3, 'השחקנים מדרגים זה את זה בלשונית "דירוג"'],
  ]
  if (steps.every(([done]) => done)) return null
  return (
    <div className="first-steps">
      <h3>צעדים ראשונים</h3>
      <ol className="steps">
        {steps.map(([done, text]) => (
          <li key={text} className={done ? 'done' : ''}>
            {done ? '✅' : '⬜'} {text}
          </li>
        ))}
      </ol>
      <p className="hint">אחרי זה, ביום המשחק: לשונית "כוחות" → מסמנים מי הגיע → "יצירת קבוצות".</p>
    </div>
  )
}

// Bib colours: one of the preset sets, or "אחר" with a colour per team.
function TeamColors({ group, save }) {
  const n = group.numTeams
  const current = colorsOf(group.colors, group.customColors) // 4 {name, emoji}
  const currentKeys = current.map((c) => Object.keys(PALETTE).find((k) => PALETTE[k] === c))
  const isCustom = group.colors === CUSTOM

  const options = [
    ...Object.keys(COLOR_SETS).map((key) => [key, describeColors(key, n)]),
    [CUSTOM, '🎨 אחר — בחירה ידנית'],
  ]

  function choose(key) {
    if (key !== CUSTOM) return save({ colors: key })
    // Start the custom list from whatever colours are showing now.
    save({ colors: CUSTOM, customColors: currentKeys.slice(0, n) })
  }

  function pick(team, colorKey) {
    const list = currentKeys.slice(0, n)
    list[team] = colorKey
    save({ customColors: list })
  }

  return (
    <div className="field">
      <span>צבעי הקבוצות (גופיות)</span>
      <OptionChips options={options} value={group.colors} onChange={choose} label="צבעי הקבוצות" />
      {isCustom && (
        <div className="custom-colors">
          {Array.from({ length: n }, (_, team) => (
            <div key={team} className="custom-color-row" role="group" aria-label={`צבע קבוצה ${team + 1}`}>
              <span className="muted">קבוצה {team + 1}:</span>
              {Object.entries(PALETTE).map(([key, c]) => {
                const mine = currentKeys[team] === key
                const takenByOther = !mine && currentKeys.slice(0, n).includes(key)
                return (
                  <button
                    type="button"
                    key={key}
                    className={`chip ${mine ? 'on' : ''}`}
                    aria-pressed={mine}
                    disabled={takenByOther}
                    title={takenByOther ? 'כבר נבחר לקבוצה אחרת' : c.name}
                    onClick={() => pick(team, key)}
                  >
                    {c.emoji} {c.name}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function GroupSettings({ slug, data, reload }) {
  const [place, setPlace] = useState(data.group.place ?? '')
  const [gameTime, setGameTime] = useState(data.group.gameTime)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(patch) {
    setBusy(true)
    try {
      await api.updateGroup(slug, patch)
      setError('')
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset className="stack plain" disabled={busy}>
      <h3>הגדרות קבוצה</h3>
      <div className="field">
        <span>ענף</span>
        <OptionChips options={sportOptions} value={data.group.sport} onChange={(sport) => save({ sport })} label="ענף" />
      </div>
      <div className="field">
        <span>מספר קבוצות בכל משחק</span>
        <OptionChips options={teamCountOptions} value={data.group.numTeams} onChange={(numTeams) => save({ numTeams })} label="מספר קבוצות" />
      </div>
      <TeamColors group={data.group} save={save} />
      <label className="field">
        <span>שעת המשחק הקבועה</span>
        <input
          type="time"
          value={gameTime}
          onChange={(e) => setGameTime(e.target.value)}
          onBlur={() => gameTime && gameTime !== data.group.gameTime && save({ gameTime })}
        />
      </label>
      <p className="hint">השעה והמקום הם ברירת מחדל להודעת הוואטסאפ. אפשר לשנות אותם למשחק מסוים במסך הקבוצות, בלי לשנות כאן.</p>
      <label className="field">
        <span>מקום המשחק הקבוע (לא חובה)</span>
        <input
          type="text"
          maxLength={40}
          placeholder="למשל: גולבול"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          onBlur={() => place.trim() !== (data.group.place ?? '') && save({ place: place.trim() || null })}
        />
      </label>
      {error && <p className="error">{error}</p>}
    </fieldset>
  )
}

const RULE_KINDS = {
  together: { label: 'ביחד', icon: '🤝', joiner: ' + ' },
  apart: { label: 'בנפרד', icon: '↔️', joiner: ' · ' },
}

function Rules({ slug, data, reload }) {
  const [kind, setKind] = useState('together')
  const [picked, setPicked] = useState([])
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const nameOf = new Map(data.players.map((p) => [p.id, p.name]))
  const maxOf = (k) => (k === 'together' ? 3 : data.group.numTeams)
  const max = maxOf(kind)
  const candidates = data.players.filter((p) => p.active && p.name.includes(filter.trim()))

  function toggle(id) {
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < max ? [...list, id] : list))
  }

  async function run(fn) {
    setBusy(true)
    try {
      await fn()
      setError('')
      await reload()
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    if (await run(() => api.addRule(slug, kind, picked))) {
      setPicked([])
      setFilter('')
    }
  }

  return (
    <div className="stack">
      <h3>חוקים לחלוקה</h3>
      <p className="hint">
        "ביחד" — השחקנים תמיד באותה קבוצה. "בנפרד" — כל אחד בקבוצה אחרת. חוק חל על מי מהם שמגיע. רק אתם רואים את
        החוקים.
      </p>

      {data.rules.length > 0 && (
        <ul className="rule-list">
          {data.rules.map((r) => (
            <li key={r.id}>
              <span>
                {RULE_KINDS[r.kind].icon} <b>{RULE_KINDS[r.kind].label}:</b>{' '}
                {r.playerIds.map((id) => nameOf.get(id) ?? '?').join(RULE_KINDS[r.kind].joiner)}
              </span>
              <button className="icon-btn" disabled={busy} aria-label="מחיקת חוק" onClick={() => run(() => api.deleteRule(slug, r.id))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="row-actions" role="group" aria-label="סוג חוק">
        {Object.entries(RULE_KINDS).map(([k, v]) => (
          <button
            key={k}
            className={`vote-btn wide ${kind === k ? 'active' : ''}`}
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k)
              setPicked((list) => list.slice(0, maxOf(k)))
            }}
          >
            {v.icon} {v.label}
          </button>
        ))}
      </div>
      <input type="text" placeholder="חיפוש שחקן" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <div className="chip-list">
        {candidates.map((p) => (
          <button key={p.id} className={`chip ${picked.includes(p.id) ? 'on' : ''}`} aria-pressed={picked.includes(p.id)} onClick={() => toggle(p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={busy || picked.length < 2} onClick={add}>
        {picked.length < 2
          ? `בחרו 2–${max} שחקנים`
          : `הוספת חוק: ${picked.map((id) => nameOf.get(id)).join(RULE_KINDS[kind].joiner)}`}
      </button>
    </div>
  )
}

const MARGINS = [0.05, 0.1, 0.2]

function SplitStyle({ slug, data, reload }) {
  const margin = data.group.varietyMargin
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(value) {
    if (value === margin) return
    setBusy(true)
    try {
      await api.updateGroup(slug, { varietyMargin: value })
      setError('')
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <h3>סגנון חלוקה</h3>
      <div className="row-actions" role="group" aria-label="סגנון חלוקה">
        <button className={`vote-btn wide ${margin === 0 ? 'active' : ''}`} aria-pressed={margin === 0} disabled={busy} onClick={() => save(0)}>
          ⚖️ הכי מאוזן
        </button>
        <button
          className={`vote-btn wide ${margin > 0 ? 'active' : ''}`}
          aria-pressed={margin > 0}
          disabled={busy}
          onClick={() => save(margin > 0 ? margin : 0.1)}
        >
          🔀 מאוזן עם גיוון
        </button>
      </div>
      {margin === 0 ? (
        <p className="hint">החלוקה הכי מאוזנת שאפשר. אותם שחקנים יקבלו תמיד את אותן קבוצות.</p>
      ) : (
        <>
          <p className="hint">
            כל פעם חלוקה אחרת, שההפרש בה גדול לכל היותר ב-{margin.toFixed(2)} מהחלוקה הכי מאוזנת. אפשר גם ללחוץ
            "חלוקה אחרת" אחרי שהקבוצות נוצרו.
          </p>
          <div className="row-actions" role="group" aria-label="מרווח גיוון">
            <span className="muted">מרווח:</span>
            {MARGINS.map((m) => (
              <button key={m} className={`chip ${margin === m ? 'on' : ''}`} aria-pressed={margin === m} disabled={busy} onClick={() => save(m)}>
                {m.toFixed(2)}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default function ManageTab({ slug, data, reload }) {
  const [error, setError] = useState('')

  return (
    <section className="card stack">
      <h2>ניהול הקבוצה</h2>
      <FirstSteps data={data} />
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

      <GroupSettings slug={slug} data={data} reload={reload} />

      <SplitStyle slug={slug} data={data} reload={reload} />

      <Rules slug={slug} data={data} reload={reload} />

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
