import { useState } from 'react'
import { api, errorMessage, recentGroups } from '../api.js'
import { parseRoster } from '../importParser.js'
import { navigate } from '../router.js'
import QuickBalancer from './QuickBalancer.jsx'
import { DEFAULT_NUM_TEAMS, DEFAULT_SPORT, SPORTS } from '../sports.js'
import OptionChips, { sportOptions, teamCountOptions } from '../components/OptionChips.jsx'
import InstallApp from '../components/InstallApp.jsx'

const REASONS = { name: 'שם לא תקין', rating: 'דירוג מחוץ לטווח 1–5', duplicate: 'שם כפול' }

function HowItWorks({ open }) {
  return (
    <details className="card howto" open={open}>
      <summary>איך זה עובד?</summary>
      <ol className="steps">
        <li>
          <b>יוצרים קבוצה</b> ומכניסים את רשימת השחקנים (אפשר עם הדירוגים שכבר יש לכם).
        </li>
        <li>
          <b>שולחים את הקישור לקבוצה בוואטסאפ.</b> כל שחקן בוחר את השם שלו ומדרג את האחרים מ-1 עד 5. הדירוגים
          אנונימיים, ואף שחקן לא רואה דירוגים של אחרים.
        </li>
        <li>
          <b>ביום המשחק</b> מסמנים מי הגיע, לוחצים "יצירת קבוצות", ומקבלים קבוצות מאוזנות שאפשר להעתיק ישר
          לוואטסאפ.
        </li>
      </ol>
      <p className="hint">רק משחק חד-פעמי? "חלוקה מהירה" — מקלידים שמות ודירוגים ומקבלים קבוצות, בלי לשמור כלום.</p>
    </details>
  )
}

function CreateGroup() {
  const [name, setName] = useState('')
  const [sport, setSport] = useState(DEFAULT_SPORT)
  const [numTeams, setNumTeams] = useState(DEFAULT_NUM_TEAMS)
  const [roster, setRoster] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const parsed = parseRoster(roster)

  async function submit(e) {
    e.preventDefault()
    if (!name.trim()) return setError('תנו שם לקבוצה.')
    if (parsed.errors.length) return setError('יש שורות לא תקינות ברשימה.')
    setBusy(true)
    setError('')
    try {
      const { slug, adminToken } = await api.createGroup({ name, sport, numTeams, players: parsed.players })
      navigate(`/g/${slug}#admin=${adminToken}`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <h2>יצירת קבוצה קבועה</h2>
      <p className="hint">
        שומרים את רשימת השחקנים פעם אחת. כל שחקן יכול לדרג את האחרים, והדירוג של כל אחד הוא ממוצע הדירוגים
        שקיבל. אתם תהיו מנהלי הקבוצה.
      </p>
      <label className="field">
        <span>שם הקבוצה</span>
        <input
          type="text"
          value={name}
          maxLength={60}
          placeholder={`למשל: ${SPORTS[sport].label === 'אחר' ? 'משחק של שלישי' : `${SPORTS[sport].label} של שלישי`}`}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="field">
        <span>ענף</span>
        <OptionChips options={sportOptions} value={sport} onChange={setSport} label="ענף" />
      </div>
      <div className="field">
        <span>לכמה קבוצות מחלקים בכל משחק? (אפשר לשנות אחר כך)</span>
        <OptionChips options={teamCountOptions} value={numTeams} onChange={setNumTeams} label="מספר קבוצות" />
      </div>
      <label className="field">
        <span>שחקנים (לא חובה) — שורה לכל שחקן, ואפשר להוסיף דירוג נוכחי בסוף השורה</span>
        <textarea rows={8} value={roster} placeholder={'יוסי כהן 4.25\nדני 3.5\nמוטי'} onChange={(e) => setRoster(e.target.value)} />
      </label>
      {parsed.players.length > 0 && <p className="hint">{parsed.players.length} שחקנים ייובאו.</p>}
      {parsed.errors.map((e) => (
        <p className="error" key={e.line}>
          שורה {e.line}: {REASONS[e.reason]} — "{e.text.trim()}"
        </p>
      ))}
      {error && <p className="error">{error}</p>}
      <button className="primary-btn" disabled={busy}>
        {busy ? 'יוצר…' : 'יצירת קבוצה'}
      </button>
    </form>
  )
}

export default function Home() {
  const [mode, setMode] = useState('group') // 'group' | 'quick'
  const groups = recentGroups.list()

  return (
    <>
      <HowItWorks open={groups.length === 0} />
      <InstallApp />
      {groups.length > 0 && (
        <section className="card stack">
          <h2>הקבוצות שלי</h2>
          <div className="size-options">
            {groups.map((g) => (
              <button key={g.slug} className="size-btn" onClick={() => navigate(`/g/${g.slug}`)}>
                {g.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'group'} className={`tab-btn ${mode === 'group' ? 'active' : ''}`} onClick={() => setMode('group')}>
          קבוצה קבועה
        </button>
        <button role="tab" aria-selected={mode === 'quick'} className={`tab-btn ${mode === 'quick' ? 'active' : ''}`} onClick={() => setMode('quick')}>
          חלוקה מהירה (בלי שמירה)
        </button>
      </div>

      {mode === 'group' ? <CreateGroup /> : <QuickBalancer />}
    </>
  )
}
