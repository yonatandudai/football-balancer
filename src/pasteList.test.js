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

  it('keeps the +1 on matched players', () => {
    const r = matchList('1. עוז ויזר +1\n2. אבי', players)
    expect(r.matched.map((m) => m.plusOne)).toEqual([true, false])
  })
})
