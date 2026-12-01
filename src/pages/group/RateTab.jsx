// Claim your name once, then rate everyone else 1–5. Only the admin sees
// averages; nobody sees individual votes.
import { useState } from 'react'
import { api, errorMessage, links, tokens } from '../../api.js'
import { MAX_VOTE, MIN_VOTE } from '../../rating.js'
import { LinkBox } from '../../components/CopyButton.jsx'

const VOTE_VALUES = Array.from({ length: MAX_VOTE - MIN_VOTE + 1 }, (_, i) => MIN_VOTE + i)

function ClaimView({ slug, players, onClaimed }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function claim(player) {
    if (!window.confirm(`לבחור את "${player.name}" כשם שלכם? אחרי זה רק מנהל הקבוצה יכול לשנות.`)) return
    setBusy(true)
    try {
      const { playerToken } = await api.claim(slug, player.id)
      tokens.set(slug, 'player', playerToken)
      onClaimed()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <section className="card stack">
      <h2>מי אתם?</h2>
      <p className="hint">בחרו את השם שלכם פעם אחת. אחר כך תוכלו לדרג את שאר השחקנים.</p>
      <div className="check-list">
        {players.map((p) => (
          <button key={p.id} className="check-item claim-item" disabled={p.claimed || busy} onClick={() => claim(p)}>
            <span className="check-name">{p.name}</span>
            {p.claimed && <span className="muted">נבחר</span>}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  )
}

function VoteView({ slug, me, players, justClaimed, onSaved }) {
  const [draft, setDraft] = useState(me.votes)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const others = players.filter((p) => p.id !== me.id)

  const changes = {}
  for (const id of new Set([...Object.keys(me.votes), ...Object.keys(draft)])) {
    if (me.votes[id] !== draft[id]) changes[id] = draft[id] ?? null
  }
  const dirty = Object.keys(changes).length > 0
  const ratedCount = others.filter((p) => draft[p.id] != null).length

  function pick(id, value) {
    setDraft((d) => {
      const next = { ...d }
      if (next[id] === value) delete next[id] // tap again to clear
      else next[id] = value
      return next
    })
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      await api.saveVotes(slug, changes)
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const personal = links.personal(slug, tokens.get(slug, 'player'))

  return (
    <section className="card stack">
      <h2>שלום {me.name} 👋</h2>
      {justClaimed ? (
        <LinkBox
          title="שמרו את הקישור האישי שלכם"
          link={personal}
          warning="הקישור הזה מזהה אתכם. פתחו אותו בטלפון אחר כדי לדרג משם, ואל תשתפו אותו."
        />
      ) : (
        <details>
          <summary>הקישור האישי שלי</summary>
          <LinkBox title="" link={personal} warning="אל תשתפו את הקישור הזה — הוא מזהה אתכם." />
        </details>
      )}

      <p className="hint">
        הדירוגים שלכם אנונימיים: אף אחד לא רואה מי דירג מה, והדירוגים משמשים רק לחלוקת הכוחות. לחיצה נוספת על אותו מספר מבטלת את
        הדירוג. דירגתם {ratedCount} מתוך {others.length}.
      </p>

      <div className="vote-list">
        {others.map((p) => (
          <div key={p.id} className="vote-row">
            <span className="check-name">{p.name}</span>
            <div className="vote-buttons" role="group" aria-label={`דירוג ${p.name}`}>
              {VOTE_VALUES.map((v) => (
                <button
                  key={v}
                  className={`vote-btn ${draft[p.id] === v ? 'active' : ''}`}
                  aria-pressed={draft[p.id] === v}
                  onClick={() => pick(p.id, v)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      <div className="sticky-save">
        <button className="primary-btn" disabled={!dirty || busy} onClick={save}>
          {busy ? 'שומר…' : dirty ? `שמירת ${Object.keys(changes).length} שינויים` : 'הכל שמור ✓'}
        </button>
      </div>
    </section>
  )
}

export default function RateTab({ slug, data, reload }) {
  const [justClaimed, setJustClaimed] = useState(false)

  if (!data.me) {
    return (
      <ClaimView
        slug={slug}
        players={data.players.filter((p) => p.active !== false)}
        onClaimed={async () => {
          setJustClaimed(true)
          await reload()
        }}
      />
    )
  }
  return (
    <VoteView
      // Remount after a save so the draft starts from what the server has.
      key={JSON.stringify(data.me.votes)}
      slug={slug}
      me={data.me}
      players={data.players.filter((p) => p.active !== false)}
      justClaimed={justClaimed}
      onSaved={reload}
    />
  )
}
