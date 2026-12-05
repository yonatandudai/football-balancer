// "Install as an app": a button on Android/Chrome, instructions on iPhone,
// nothing when already installed or dismissed.
import { useEffect, useState } from 'react'
import { canPromptInstall, isIOS, isStandalone, onInstallChange, promptInstall } from '../install.js'

const DISMISS_KEY = 'fb:install-dismissed'

function dismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export default function InstallApp() {
  const [, rerender] = useState(0)
  const [hidden, setHidden] = useState(dismissed)
  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), [])

  if (hidden || isStandalone()) return null

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // fine, it just shows again next time
    }
    setHidden(true)
  }

  if (canPromptInstall()) {
    return (
      <div className="install-box">
        <span>📲 אפשר להתקין את האתר כאפליקציה בטלפון — אייקון במסך הבית, בלי חנות ובלי הורדה.</span>
        <div className="row-actions">
          <button className="primary-btn small" onClick={promptInstall}>
            התקנה
          </button>
          <button className="secondary-btn small" onClick={dismiss}>
            לא עכשיו
          </button>
        </div>
      </div>
    )
  }

  if (isIOS()) {
    return (
      <div className="install-box">
        <span>
          📲 <b>להתקנה באייפון:</b> לחצו על כפתור השיתוף ⬆️ בספארי ← "הוספה למסך הבית". באפליקציה המותקנת
          הדביקו פעם אחת את הקישור האישי שלכם (למטה, "יש לכם קישור אישי?").
        </span>
        <button className="secondary-btn small" onClick={dismiss}>
          הבנתי
        </button>
      </div>
    )
  }

  return null
}
