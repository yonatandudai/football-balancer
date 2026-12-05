// A row of mutually exclusive buttons (sport, number of teams, ...).
import { SPORTS, TEAM_COUNTS } from '../sports.js'

export default function OptionChips({ options, value, onChange, label }) {
  return (
    <div className="size-options" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button
          type="button"
          key={key}
          className={`size-btn ${value === key ? 'active' : ''}`}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export const sportOptions = Object.entries(SPORTS).map(([key, s]) => [key, `${s.emoji} ${s.label}`])
export const teamCountOptions = TEAM_COUNTS.map((n) => [n, `${n} קבוצות`])
