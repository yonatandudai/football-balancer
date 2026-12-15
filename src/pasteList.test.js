import { describe, expect, it } from 'vitest'
import { cleanLine, matchList } from './pasteList.js'

const players = [
  { id: 1, name: 'גיא לוריא' },
  { id: 2, name: 'גיא כהן' },
  { id: 3, name: 'עוז ויזר' },
  { id: 4, name: 'אסף גוזלן' },
  { id: 5, name: 'אבי' },
  { id: 6, name: "ג'קי" },
]
const names = (list) => list.map((m) => m.player.name)

describe('cleanLine', () => {
  it('strips numbering, emoji, parentheses and bidi marks', () => {
    expect(cleanLine('16. עוז ויזר ✅')).toMatchObject({ name: 'עוז ויזר', plusOne: false })
    expect(cleanLine('‏3) אבי (אולי מאחר)')).toMatchObject({ name: 'אבי' })
    expect(cleanLine('- אסף גוזלן ⚽')).toMatchObject({ name: 'אסף גוזלן', display: 'אסף גוזלן' })
  })

  it('spots plus-ones', () => {
    expect(cleanLine('4. אבי +1')).toMatchObject({ name: 'אבי', plusOne: true })
    expect(cleanLine('4. אבי + 1')).toMatchObject({ name: 'אבי', plusOne: true })
  })

  it('skips empty slots and lines without letters', () => {
    expect(cleanLine('14.')).toBeNull()
    expect(cleanLine('')).toBeNull()
    expect(cleanLine('⚽⚽⚽')).toBeNull()
    expect(cleanLine('20:00')).toBeNull()
    expect(cleanLine('כדורגל שלישי 20:00 ⚽')).toBeNull()
  })
})

describe('matchList', () => {
  it('matches exact names and unique word prefixes', () => {
    const r = matchList('1. עוז ויזר\n2. גיא ל\n3. אסף\n4. ג׳קי', players)
    expect(names(r.matched)).toEqual(['עוז ויזר', 'גיא לוריא', 'אסף גוזלן', "ג'קי"])
    expect(r.ambiguous).toEqual([])
    expect(r.unknown).toEqual([])
  })

  it('reports ambiguous lines with their candidates', () => {
    const r = matchList('גיא', players)
    expect(r.matched).toEqual([])
    expect(r.ambiguous[0].candidates.map((p) => p.id)).toEqual([1, 2])
  })

  it('prefers an exact name over prefix matches', () => {
    const r = matchList('אבי', [...players, { id: 7, name: 'אבי לוי' }])
    expect(names(r.matched)).toEqual(['אבי'])
  })

  it('reports unknown names, cleaned, and ignores duplicates', () => {
    const r = matchList('כדורגל שלישי ⚽\nיום ג׳ 20:00\n1. אבי\n2. אבי\n3. משה (חבר של עוז) +1\n4.\n5.', players)
    expect(names(r.matched)).toEqual(['אבי'])
    expect(r.unknown.map((u) => u.name)).toEqual(['כדורגל שלישי', 'משה'])
    expect(r.unknown[1].plusOne).toBe(true)
  })

  it('prefers whole words over partial ones', () => {
    const r = matchList('דוד', [{ id: 1, name: 'דוד ביטון' }, { id: 2, name: 'דודא' }])
    expect(names(r.matched)).toEqual(['דוד ביטון'])
  })

  it('matches a last name or nickname word anywhere in the name', () => {
    const r = matchList('מיני\nלוריא', [{ id: 1, name: 'רום מיני' }, { id: 2, name: 'גיא לוריא' }])
    expect(names(r.matched)).toEqual(['רום מיני', 'גיא לוריא'])
  })

  it('tolerates ו / י spelling differences and final letters', () => {
    const roster = [{ id: 1, name: 'עומרי' }, { id: 2, name: 'גונדא' }, { id: 3, name: 'איתי מעוז' }]
    const r = matchList('עמרי\nגונדה\nאיתי מעז', roster)
    expect(names(r.matched)).toEqual(['עומרי', 'גונדא', 'איתי מעוז'])
  })

  it('uses remembered nicknames first', () => {
    const roster = [{ id: 1, name: 'רום מיני' }, { id: 2, name: 'שחר קדם' }]
    const r = matchList('שחק', roster, { שחק: 2 })
    expect(names(r.matched)).toEqual(['שחר קדם'])
    expect(r.matched[0].viaAlias).toBe(true)
    expect(matchList('שחק', roster).unknown).toHaveLength(1)
  })

  it('reads "חבר של X" as X +1', () => {
    const roster = [{ id: 1, name: 'עומרי' }, { id: 2, name: 'אבי' }]
    for (const line of ['חבר עמרי', 'החבר של עמרי', 'אורח של עמרי', 'חברה של עמרי']) {
      const r = matchList(line, roster)
      expect(r.matched).toMatchObject([{ player: { id: 1 }, plusOne: true }])
    }
    // Listed on his own too: ticked once, plus the guest line.
    const both = matchList('1) עמרי\n2) חבר עמרי', roster)
    expect(both.matched.map((m) => [m.player.id, m.plusOne])).toEqual([[1, false], [1, true]])
  })

  it('handles a real WhatsApp list and stops at the waiting list', () => {
    const roster = ['אסף גוזלן', 'רום מיני', 'שחק', 'עומרי', 'עוז ויזר', 'אבי', 'עוז מדואל', 'שי', 'אסף בסאלי']
      .map((name, id) => ({ id, name }))
    const list = `*סגל לראשון ב19:00 בחי כיף ⚽*
1) אסף גוזלן
2) מיני
3) שחק
4) עמרי
5) עידו חקשור
6) עוז ויזר
7) אבי
8) עוז
13) עוז מדואל
17) אסף בסאלי

*ממתינים*
1) שי
2) חבר עמרי
3)`
    const r = matchList(list, roster)
    expect(names(r.matched)).toEqual(['אסף גוזלן', 'רום מיני', 'שחק', 'עומרי', 'עוז ויזר', 'אבי', 'עוז מדואל', 'אסף בסאלי'])
    expect(r.unknown.map((u) => u.name)).toEqual(['עידו חקשור'])
    expect(r.ambiguous.map((a) => a.line)).toEqual(['8) עוז'])
  })

  it('stops at other waiting-list headings', () => {
    for (const heading of ['ממתינים:', '*מזמינים*', 'רשימת המתנה', '⏳ המתנה ⏳']) {
      expect(cleanLine(heading)).toEqual({ waiting: true })
    }
  })

  it('keeps the +1 on matched players', () => {
    const r = matchList('1. עוז ויזר +1\n2. אבי', players)
    expect(r.matched.map((m) => m.plusOne)).toEqual([true, false])
  })
})
