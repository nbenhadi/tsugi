import { describe, expect, it } from 'vitest'
import { isQueued, nextInTurn, staleActive } from './queue.js'
import { RULES, minutesAgo, pull } from './test-pulls.js'

describe('isQueued', () => {
  it('is true with the queue label', () => {
    expect(isQueued(pull(1), RULES)).toBe(true)
  })

  it('is false without the queue label', () => {
    expect(isQueued(pull(1, { labels: ['bug'] }), RULES)).toBe(false)
  })

  it('is false when the pull request failed', () => {
    expect(isQueued(pull(1, { labels: ['queue', 'queue: failed'] }), RULES)).toBe(false)
  })
})

describe('nextInTurn', () => {
  it('is nothing when nobody is in the queue', () => {
    expect(nextInTurn([pull(1, { labels: [] })], RULES)).toBeUndefined()
    expect(nextInTurn([], RULES)).toBeUndefined()
  })

  it('takes the most urgent, then the oldest', () => {
    const urgent = pull(1, { labels: ['queue', 'priority: urgent'], createdAt: minutesAgo(1) })
    const old = pull(2, { createdAt: minutesAgo(900) })
    expect(nextInTurn([old, urgent], RULES)).toBe(urgent)
    expect(nextInTurn([urgent, old], RULES)).toBe(urgent)
  })

  it('works with only the light data of a pull request', () => {
    const light = { number: 7, labels: ['queue'], createdAt: minutesAgo(5) }
    expect(nextInTurn([light], RULES)).toBe(light)
  })

  it('leaves out the ones that failed', () => {
    const failed = pull(1, { labels: ['queue', 'queue: failed'], createdAt: minutesAgo(900) })
    const waiting = pull(2)
    expect(nextInTurn([failed, waiting], RULES)).toBe(waiting)
  })
})

describe('staleActive', () => {
  const active = (number: number, extra: string[] = []) =>
    pull(number, { labels: ['queue', 'queue: active', ...extra] })

  it('is empty when only the one in turn is active', () => {
    const first = active(1)
    expect(staleActive([first, pull(2, { labels: ['queue'] })], first, RULES)).toEqual([])
  })

  it('lists the others that are still active', () => {
    const first = active(1)
    const stale = active(2)
    expect(staleActive([first, stale], first, RULES)).toEqual([stale])
  })

  it('includes one that failed and kept the label', () => {
    const stale = active(2, ['queue: failed'])
    expect(staleActive([stale], undefined, RULES)).toEqual([stale])
  })

  it('lists every active one when nobody is in turn', () => {
    expect(staleActive([active(1), active(2)], undefined, RULES)).toHaveLength(2)
  })
})
