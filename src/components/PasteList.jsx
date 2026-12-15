// "Paste the WhatsApp list": ticks the players it recognises, adds a guest for
// every "+1", and leaves anything unclear for the user to resolve in one tap.
import { useState } from 'react'
import { matchList } from '../pasteList.js'

export const GUEST_RATING = 3

export default function PasteList({ players, onApply, onPick, onGuest }) {
  const [text, setText] = useState('')
  const [report, setReport] = useState(null)

  function apply() {
    const r = matchList(text, players)
    const plusOnes = r.matched
      .filter((m) => m.plusOne)
      .map((m) => ({ name: `החבר של ${m.player.name}`, rating: GUEST_RATING, with: m.player.id }))
    onApply(
      r.matched.map((m) => m.player.id),
      plusOnes
    )
    setReport({ count: r.matched.length, plusOnes: plusOnes.length, ambiguous: r.ambiguous, unknown: r.unknown })
  }

  const drop = (kind, item) => setReport((rep) => ({ ...rep, [kind]: rep[kind].filter((x) => x !== item) }))

  function pick(kind, item, player) {
    onPick(player.id)
    if (item.plusOne) onGuest({ name: `החבר של ${player.name}`, rating: GUEST_RATING, with: player.id })
    drop(kind, item)
  }

  function asGuest(item) {
    onGuest({ name: `${item.name} (אורח)`, rating: GUEST_RATING, with: null })
    drop('unknown', item)
  }

  return (
    <details className="paste-list">
      <summary>📋 הדבקת רשימה מוואטסאפ</summary>
      <p className="hint">העתיקו את רשימת המגיעים מהקבוצה והדביקו כאן. השמות יסומנו אוטומטית, ו-<bdi>+1</bdi> יוסיף אורח שישחק עם מי שהביא אותו.</p>
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1. גיא לוריא\n2. עוז +1\n3. אסף'} />
      <button type="button" className="secondary-btn small" disabled={!text.trim()} onClick={apply}>
        סימון השחקנים מהרשימה
      </button>

      {report && (
        <div className="paste-report">
          <p className="success">
            ✅ סומנו {report.count} שחקנים{report.plusOnes > 0 && ` ונוספו ${report.plusOnes} אורחים (דירוג ${GUEST_RATING}, אפשר להסיר)`}
          </p>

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
        </div>
      )}
    </details>
  )
}
