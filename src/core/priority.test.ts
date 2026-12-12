import { describe, expect, it } from 'vitest'
import { byTurn, rankOf } from './priority.js'
import { RULES, minutesAgo, pull } from './test-pulls.js'

describe('rankOf', () => {
  it('ranks the labels from the most to the least urgent', () => {
    const ranks = ['priority: urgent', 'priority: high', 'priority: normal', 'priority: low'].map(
      (label) => rankOf(pull(1, { labels: ['queue', label] }), RULES)
    )
    expect(ranks).toEqual([0, 1, 2, 3])
  })

  it('ranks a pull request with no priority as normal', () => {
    expect(rankOf(pull(1), RULES)).toBe(2)
  })

  it('takes the most urgent label when there are several', () => {
    const labels = ['queue', 'priority: low', 'priority: high']
    expect(rankOf(pull(1, { labels }), RULES)).toBe(1)
  })

  it('ignores labels that are not priorities', () => {
    expect(rankOf(pull(1, { labels: ['queue', 'bug'] }), RULES)).toBe(2)
  })

  it('works with a list of three, where normal is the middle', () => {
    const rules = { ...RULES, priorityLabels: ['high', 'normal', 'low'] }
    expect(rankOf(pull(1), rules)).toBe(1)
  })

  it('works with a list of one', () => {
    const rules = { ...RULES, priorityLabels: ['first'] }
    expect(rankOf(pull(1), rules)).toBe(0)
  })

  it('works with no priority labels at all', () => {
    const rules = { ...RULES, priorityLabels: [] }
    expect(rankOf(pull(1), rules)).toBe(0)
  })
})

describe('byTurn', () => {
  it('puts the more urgent first', () => {
    const urgent = pull(1, { labels: ['queue', 'priority: urgent'] })
    const low = pull(2, { labels: ['queue', 'priority: low'], createdAt: minutesAgo(999) })
    expect([low, urgent].sort(byTurn(RULES))).toEqual([urgent, low])
  })

  it('puts the older first when the priority is the same', () => {
    const older = pull(1, { createdAt: minutesAgo(100) })
    const newer = pull(2, { createdAt: minutesAgo(10) })
    expect([newer, older].sort(byTurn(RULES))).toEqual([older, newer])
  })

  it('puts the lower number first when all else is the same', () => {
    const first = pull(1, { createdAt: minutesAgo(10) })
    const second = pull(2, { createdAt: minutesAgo(10) })
    expect([second, first].sort(byTurn(RULES))).toEqual([first, second])
  })
})
