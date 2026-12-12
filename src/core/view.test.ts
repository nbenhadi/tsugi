import { describe, expect, it } from 'vitest'
import { buildQueueView } from './view.js'
import { RULES, minutesAgo, pull } from './test-pulls.js'

const listed = (number: number, extra: Parameters<typeof pull>[1] = {}) => ({
  ...pull(number, extra),
  title: `title ${number}`,
})

describe('buildQueueView', () => {
  it('is empty when there is nothing', () => {
    expect(buildQueueView([], RULES, undefined)).toEqual([])
  })

  it('numbers the queue in the order of the turns', () => {
    const view = buildQueueView(
      [
        listed(1, { createdAt: minutesAgo(10) }),
        listed(2, { createdAt: minutesAgo(50) }),
        listed(3, { labels: ['queue', 'priority: urgent'], createdAt: minutesAgo(1) }),
      ],
      RULES,
      undefined
    )
    expect(view.map((item) => [item.number, item.position])).toEqual([
      [3, 1],
      [2, 2],
      [1, 3],
    ])
  })

  it('marks the first one as in turn and the rest as waiting', () => {
    const view = buildQueueView([listed(1), listed(2)], RULES, undefined)
    expect(view.map((item) => item.state)).toEqual(['turn', 'waiting'])
  })

  it('puts the failed ones at the end, with no position', () => {
    const failed = listed(9, { labels: ['queue', 'queue: failed'], createdAt: minutesAgo(999) })
    const view = buildQueueView([failed, listed(1)], RULES, undefined)
    expect(view.map((item) => [item.number, item.state, item.position])).toEqual([
      [1, 'turn', 1],
      [9, 'failed', 0],
    ])
  })

  it('shows the title, the age and the priority label', () => {
    const [item] = buildQueueView(
      [listed(1, { labels: ['queue', 'priority: high'], createdAt: 123 })],
      RULES,
      undefined
    )
    expect(item).toMatchObject({ title: 'title 1', createdAt: 123, priority: 'priority: high' })
  })

  it('says normal when there is no priority label', () => {
    const [item] = buildQueueView([listed(1)], RULES, undefined)
    expect(item?.priority).toBe('priority: normal')
  })

  it('knows if the pull request has the active label', () => {
    const view = buildQueueView([listed(1), listed(2, { labels: ['queue'] })], RULES, undefined)
    expect(view.map((item) => [item.number, item.active])).toEqual([
      [2, false],
      [1, true],
    ])
  })

  it('puts the note on the one in turn only', () => {
    const view = buildQueueView([listed(1), listed(2)], RULES, 'wait: checks_running')
    expect(view.map((item) => item.note)).toEqual(['wait: checks_running', ''])
  })
})
