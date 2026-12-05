import { useCallback, useEffect, useState } from 'react'
import { absorbTokensFromHash, api, errorMessage, recentGroups, tokens } from '../../api.js'
import { navigate } from '../../router.js'
import TeamsTab from './TeamsTab.jsx'
import RateTab from './RateTab.jsx'
import ManageTab from './ManageTab.jsx'
import { sportOf } from '../../sports.js'

// Opens by itself on the first visit to a group in this browser.
function GroupHelp({ slug, isAdmin }) {
  const [open] = useState(() => !tokens.get(slug, 'help-seen'))
  useEffect(() => tokens.set(slug, 'help-seen', '1'), [slug])
  return (
    <details className="howto" open={open}>
      <summary>איך זה עובד?</summary>
      {isAdmin ? (
        <ol className="steps">
          <li>
            בלשונית <b>ניהול</b>: מוסיפים שחקנים ושולחים לקבוצת הוואטסאפ את <b>הקישור לקבוצה</b> (לא את קישור המנהל).
          </li>
          <li>
            כל שחקן נכנס ללשונית <b>דירוג</b>, בוחר את השם שלו ומדרג את האחרים. אתם היחידים שרואים את הדירוגים.
          </li>
          <li>
            ביום המשחק: לשונית <b>כוחות</b> → מסמנים מי הגיע → "יצירת קבוצות" → "ייצוא לוואטסאפ".
          </li>
        </ol>
      ) : (
        <ol className="steps">
          <li>
            בלשונית <b>דירוג</b> בוחרים את השם שלכם (פעם אחת) ומדרגים את שאר השחקנים מ-1 עד 5.
          </li>
          <li>הדירוגים אנונימיים: אף אחד לא רואה מי דירג מה, ושחקנים לא רואים דירוגים בכלל.</li>
          <li>
            ביום המשחק: לשונית <b>כוחות</b> → מסמנים מי הגיע → "יצירת קבוצות". החלוקה מאוזנת לפי הדירוגים של כולם.
          </li>
        </ol>
      )}
    </details>
  )
}

export default function GroupPage({ slug }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState('teams')

  const load = useCallback(async () => {
    try {
      const d = await api.getGroup(slug)
      // Tokens that stopped working (claim reset by admin) are dropped.
      if (!d.me && tokens.get(slug, 'player')) {
        tokens.set(slug, 'player', null)
        setNotice('הקישור האישי שלכם כבר לא בתוקף. בחרו את השם שלכם מחדש בלשונית "דירוג".')
      }
      if (!d.isAdmin && tokens.get(slug, 'admin')) tokens.set(slug, 'admin', null)
      recentGroups.remember(slug, d.group.name)
      setData(d)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [slug])

  useEffect(() => {
    const hadAdmin = new URLSearchParams(window.location.hash.slice(1)).has('admin')
    absorbTokensFromHash(slug)
    if (hadAdmin) setTab('manage')
    load()
  }, [slug, load])

  if (error && !data) {
    return (
      <section className="card stack">
        <p className="error">{error}</p>
        <button className="secondary-btn" onClick={() => navigate('/')}>
          → לדף הבית
        </button>
      </section>
    )
  }
  if (!data) return <p className="hint center">טוען…</p>

  const visiblePlayers = data.players.filter((p) => p.active !== false)
  const tabs = [
    ['teams', 'כוחות'],
    ['rate', 'דירוג'],
    ...(data.isAdmin ? [['manage', 'ניהול']] : []),
  ]

  return (
    <>
      <div className="group-title">
        <button className="link-btn" onClick={() => navigate('/')}>
          → דף הבית
        </button>
        <h2>
          {sportOf(data.group.sport).emoji} {data.group.name}
        </h2>
      </div>
      <GroupHelp slug={slug} isAdmin={data.isAdmin} />
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}

      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`tab-btn ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'teams' && <TeamsTab slug={slug} players={visiblePlayers} group={data.group} />}
      {tab === 'rate' && <RateTab slug={slug} data={data} reload={load} />}
      {tab === 'manage' && data.isAdmin && <ManageTab slug={slug} data={data} reload={load} />}
    </>
  )
}
