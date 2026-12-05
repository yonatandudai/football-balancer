import { useState } from 'react'
import { buildWhatsAppMessage, copyToClipboard } from '../whatsapp.js'
import { spread } from '../balance.js'
import { colorsOf, DEFAULT_GAME_TIME } from '../teamColors.js'

// defaultTime / defaultPlace come from the group settings; editing them here
// changes only tonight's message and isn't saved.
export default function TeamsResult({ teams, spreadWithoutRules, emoji, defaultPlace, defaultTime, colors, customColors, children }) {
  const [gameTime, setGameTime] = useState(defaultTime ?? DEFAULT_GAME_TIME)
  const [place, setPlace] = useState(defaultPlace ?? '')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const message = buildWhatsAppMessage(teams, gameTime, { emoji, place: place.trim() || null, colors, customColors })
  const palette = colorsOf(colors, customColors)
  // Group teams for non-admins come without ratings or totals.
  const showRatings = teams.every((t) => t.sum != null)

  async function exportToWhatsApp() {
    if (await copyToClipboard(message)) {
      setError('')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else {
      setError('ההעתקה נכשלה — אפשר להעתיק ידנית מהתיבה למעלה.')
    }
  }

  return (
    <>
      <div className="teams-grid">
        {teams.map((team, i) => (
          <div className="team-card" key={i}>
            <h3>
              קבוצה {i + 1} · {palette[i]?.emoji} {palette[i]?.name}
            </h3>
            <ul>
              {team.players.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  {showRatings && <span className="ranking-pill">{p.ranking}</span>}
                </li>
              ))}
            </ul>
            <div className="team-footer">
              <span>{team.players.length} שחקנים</span>
              {showRatings && <span>סה"כ: {team.sum}</span>}
            </div>
          </div>
        ))}
      </div>
      {showRatings && (
        <p className="hint">
          הפרש בין הקבוצה החזקה לחלשה: {spread(teams).toFixed(2)}
          {spreadWithoutRules != null && ` (בלי החוקים: ${spreadWithoutRules.toFixed(2)})`}
        </p>
      )}

      <div className="export-section">
        <div className="export-time-row">
          <label htmlFor="game-time">שעת המשחק</label>
          <input id="game-time" type="time" value={gameTime} onChange={(e) => setGameTime(e.target.value)} />
        </div>
        <div className="export-time-row">
          <label htmlFor="game-place">מקום</label>
          <input id="game-place" type="text" maxLength={40} placeholder="לא חובה" value={place} onChange={(e) => setPlace(e.target.value)} />
        </div>
        <textarea className="export-preview" dir="rtl" readOnly rows={7 + teams.length} value={message} />
        <button className="primary-btn" onClick={exportToWhatsApp}>
          {copied ? '✅ הועתק! אפשר להדביק בוואטסאפ' : '📋 ייצוא לוואטסאפ'}
        </button>
        {error && <p className="error">{error}</p>}
      </div>

      {children && <div className="button-row">{children}</div>}
    </>
  )
}
