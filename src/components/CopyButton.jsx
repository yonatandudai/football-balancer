import { useState } from 'react'
import { copyToClipboard } from '../whatsapp.js'

export default function CopyButton({ text, label = 'העתקה', className = 'secondary-btn' }) {
  const [state, setState] = useState('idle')
  async function copy() {
    setState((await copyToClipboard(text)) ? 'done' : 'failed')
    setTimeout(() => setState('idle'), 2000)
  }
  return (
    <button type="button" className={className} onClick={copy}>
      {state === 'done' ? '✅ הועתק' : state === 'failed' ? 'ההעתקה נכשלה' : label}
    </button>
  )
}

export function LinkBox({ title, link, warning }) {
  return (
    <div className="link-box">
      <strong>{title}</strong>
      <div className="link-row">
        <input type="text" readOnly dir="ltr" value={link} onFocus={(e) => e.target.select()} />
        <CopyButton text={link} />
      </div>
      {warning && <p className="hint">{warning}</p>}
    </div>
  )
}
