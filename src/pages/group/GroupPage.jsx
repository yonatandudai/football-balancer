import { useCallback, useEffect, useState } from 'react'
import { absorbTokensFromHash, api, errorMessage, recentGroups, tokens } from '../../api.js'
import { navigate } from '../../router.js'
import TeamsTab from './TeamsTab.jsx'
import RateTab from './RateTab.jsx'
import ManageTab from './ManageTab.jsx'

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
        <h2>{data.group.name}</h2>
      </div>
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}

      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`tab-btn ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'teams' && <TeamsTab slug={slug} players={visiblePlayers} variety={data.group.varietyMargin > 0} />}
      {tab === 'rate' && <RateTab slug={slug} data={data} reload={load} />}
      {tab === 'manage' && data.isAdmin && <ManageTab slug={slug} data={data} reload={load} />}
    </>
  )
}
