import { describe, expect, it } from 'vitest'
import { parseRoster } from './importParser.js'

describe('parseRoster', () => {
  it('reads names with optional trailing ratings in common formats', () => {
    const { players, errors } = parseRoster('יוסי כהן 4.25\nדני, 3.5\nAvi\t4\n  מוטי  \n\nרון: 2,75\nבן-חיים 3')
    expect(errors).toEqual([])
    expect(players).toEqual([
      { name: 'יוסי כהן', rating: 4.25 },
      { name: 'דני', rating: 3.5 },
      { name: 'Avi', rating: 4 },
      { name: 'מוטי', rating: null },
      { name: 'רון', rating: 2.75 },
      { name: 'בן-חיים', rating: 3 },
    ])
  })

  it('reports out-of-range ratings and duplicates with line numbers', () => {
    const { players, errors } = parseRoster('דני 7\nאבי 3\nאבי 4')
    expect(players).toEqual([{ name: 'אבי', rating: 3 }])
    expect(errors.map((e) => [e.line, e.reason])).toEqual([
      [1, 'rating'],
      [3, 'duplicate'],
    ])
  })
})
