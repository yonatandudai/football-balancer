// "Paste the WhatsApp list": ticks the players it recognises, adds a guest for
// every "+1" / "חבר של X", and leaves anything unclear for the user to
// resolve in one tap. Resolutions are remembered on this device as nicknames,
// so next week "מיני" is matched to "רום מיני" straight away.
import { useState } from 'react'
import { matchList } from '../pasteList.js'

export const GUEST_RATING = 3

const aliasKey = (slug) => `fb:${slug}:aliases`
function loadAliases(slug) {
  try {
    return JSON.parse(localStorage.getItem(aliasKey(slug))) ?? {}
  } catch {
    return {}
  }
}
function saveAliases(slug, aliases) {
  try {
    localStorage.setItem(aliasKey(slug), JSON.stringify(aliases))
  } catch {
    // storage full or blocked: nicknames just aren't remembered
  }
}

const plusOneOf = (player) => ({ name: `החבר של ${player.name}`, rating: GUEST_RATING, with: player.id })

export default function PasteList({ slug, players, onApply, onPick, onUnpick, onGuest }) {
  const [text, setText] = useState('')
  const [report, setReport] = useState(null)

  function apply() {
    const r = matchList(text, players, loadAliases(slug))
    const plusOnes = r.matched.filter((m) => m.plusOne).map((m) => plusOneOf(m.player))
    onApply(
      r.matched.map((m) => m.player.id),
      plusOnes
    )
    setReport({
      count: new Set(r.matched.map((m) => m.player.id)).size,
      plusOnes: plusOnes.length,
      viaAlias: r.matched.filter((m) => m.viaAlias),
      ambiguous: r.ambiguous,
      unknown: r.unknown,
    })
  }

  const drop = (kind, item) => setReport((rep) => ({ ...rep, [kind]: rep[kind].filter((x) => x !== item) }))

  function pick(kind, item, player) {
    saveAliases(slug, { ...loadAliases(slug), [item.key]: player.id })
    onPick(player.id)
    if (item.plusOne) onGuest(plusOneOf(player))
    drop(kind, item)
  }

  // A remembered nickname was wrong: forget it, untick, and ask again.
  function forget(item) {
    const aliases = loadAliases(slug)
    delete aliases[item.key]
    saveAliases(slug, aliases)
    onUnpick(item.player.id)
    setReport((rep) => ({
      ...rep,
      viaAlias: rep.viaAlias.filter((x) => x !== item),
      unknown: [...rep.unknown, { ...item, name: item.display }],
    }))
  }

  function asGuest(item) {
    onGuest({ name: `${item.name} (אורח)`, rating: GUEST_RATING, with: null })
    drop('unknown', item)
  }

  return (
    <details className="paste-list">
      <summary>📋 הדבקת רשימה מוואטסאפ</summary>
      <p className="hint">
        העתיקו את רשימת המגיעים מהקבוצה והדביקו כאן. השמות יסומנו אוטומטית; <bdi dir="ltr">+1</bdi> או "חבר של…" יוסיפו אורח שישחק
        עם מי שהביא אותו. רשימת הממתינים לא נכללת.
      </p>
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1) גיא לוריא\n2) עוז +1\n3) חבר של אסף'} />
      <button type="button" className="secondary-btn small" disabled={!text.trim()} onClick={apply}>
        סימון השחקנים מהרשימה
      </button>

      {report && (
        <div className="paste-report">
          <p className="success">
            ✅ סומנו {report.count} שחקנים{report.plusOnes > 0 && ` ונוספו ${report.plusOnes} אורחים (דירוג ${GUEST_RATING}, אפשר לשנות למטה)`}
          </p>

          {report.viaAlias.length > 0 && (
            <div className="row-actions alias-row">
              <span className="hint">זוהו לפי כינוי שמור:</span>
              {report.viaAlias.map((item) => (
                <button key={item.key} type="button" className="chip" title="שכחו את הכינוי" onClick={() => forget(item)}>
                  {item.key} → {item.player.name} ✕
                </button>
              ))}
            </div>
          )}

          {report.ambiguous.map((item) => (
            <div key={item.line} className="paste-item">
              <span>
                ❓ <b>{item.line}</b> — מי זה?
              </span>
              <div className="row-actions">
                {item.candidates.map((p) => (
                  <button key={p.id} type="button" className="chip" onClick={() => pick('ambiguous', item, p)}>
                    {p.name}
                  </button>
                ))}
                <button type="button" className="chip" onClick={() => drop('ambiguous', item)}>
                  דלג
                </button>
              </div>
            </div>
          ))}

          {report.unknown.map((item) => (
            <div key={item.line} className="paste-item">
              <span>
                🤷 <b>{item.line}</b> — לא נמצא בקבוצה
              </span>
              <div className="row-actions">
                <button type="button" className="chip" onClick={() => asGuest(item)}>
                  הוספה כאורח
                </button>
                <select
                  value=""
                  aria-label={`${item.line} הוא בעצם`}
                  onChange={(e) => {
                    const p = players.find((x) => String(x.id) === e.target.value)
                    if (p) pick('unknown', item, p)
                  }}
                >
                  <option value="">זה בעצם…</option>
                  {players.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="chip" onClick={() => drop('unknown', item)}>
                  דלג
                </button>
              </div>
            </div>
          ))}

          {report.ambiguous.length + report.unknown.length > 0 && (
            <p className="hint">מה שתבחרו כאן יישמר במכשיר הזה, ובפעם הבאה יזוהה אוטומטית.</p>
          )}
        </div>
      )}
    </details>
  )
}
