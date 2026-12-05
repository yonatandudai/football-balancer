import { describe, expect, it } from 'vitest'
import { buildWhatsAppMessage } from './whatsapp.js'

const teams = (n) => Array.from({ length: n }, (_, i) => ({ players: [{ name: `A${i}` }, { name: `B${i}` }] }))

describe('buildWhatsAppMessage', () => {
  it('writes the place after "ב" and uses the sport emoji', () => {
    const msg = buildWhatsAppMessage(teams(2), '21:00', { emoji: '🏀', place: 'אולם הספורט' })
    expect(msg.split('\n')[0]).toBe('כוחות להיום ב-21:00 באולם הספורט 🏀🔥')
  })

  it('leaves the place out when there is none', () => {
    expect(buildWhatsAppMessage(teams(3), '20:00').split('\n')[0]).toBe('כוחות להיום ב-20:00 ⚽🔥')
  })

  it('uses the chosen colour set', () => {
    const msg = buildWhatsAppMessage(teams(3), '20:00', { colors: 'white' })
    expect(msg).toContain('קבוצה 1- לבן⚪:')
    expect(msg).toContain('קבוצה 3- כתום🟠:')
  })

  it('labels up to 4 teams with different colours', () => {
    const msg = buildWhatsAppMessage(teams(4), '20:00')
    for (const label of ['ירוק🟢', 'כחול🔵', 'אדום🔴', 'צהוב🟡']) expect(msg).toContain(label)
  })
})
