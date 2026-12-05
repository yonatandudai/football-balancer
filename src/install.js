// "Install as an app" support.
//
// Android / desktop Chrome fire `beforeinstallprompt` when the site qualifies
// as installable (manifest + service worker). We keep that event and call
// .prompt() when the user taps our button. iPhone never fires it; there the
// user installs by hand (Share → Add to Home Screen), so we show instructions.
//
// The event can fire before any React component is mounted, so it's captured
// here, at module load (imported from main.jsx).
let deferred = null
const listeners = new Set()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // stop Chrome's own mini-bar; we show our own button
    deferred = e
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((fn) => fn())
  })
}

export const canPromptInstall = () => deferred !== null

export async function promptInstall() {
  if (!deferred) return false
  deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  listeners.forEach((fn) => fn())
  return outcome === 'accepted'
}

export function onInstallChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Running as an installed app (opened from the home-screen icon)? */
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
