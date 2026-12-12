import { describe, expect, it } from 'vitest'
import { decide } from './decide.js'
import { NOW, RULES, minutesAgo, pull } from './test-pulls.js'
import type { PullRequest } from './types.js'

function next(pulls: PullRequest[]) {
  return decide({ pulls, now: NOW }, RULES)
}

describe('who is in the queue', () => {
  it('does nothing when there are no pull requests', () => {
    expect(next([])).toEqual({ kind: 'idle' })
  })

  it('does nothing when none has the queue label', () => {
    expect(next([pull(1, { labels: ['bug'] }), pull(2, { labels: [] })])).toEqual({ kind: 'idle' })
  })

  it('leaves out a pull request that already failed', () => {
    expect(next([pull(1, { labels: ['queue', 'queue: failed'] })])).toEqual({ kind: 'idle' })
  })

  it('goes to the next one when the first one failed before', () => {
    const failed = pull(1, { labels: ['queue', 'queue: failed'] })
    expect(next([failed, pull(2)])).toEqual({ kind: 'merge', number: 2, sha: 'sha-2' })
  })
})

describe('whose turn it is', () => {
  it('takes the most urgent', () => {
    const urgent = pull(5, { labels: ['queue', 'priority: urgent'] })
    expect(next([pull(1), pull(2), urgent])).toMatchObject({ number: 5 })
  })

  it('takes the oldest when the priority is the same', () => {
    expect(
      next([pull(1, { createdAt: minutesAgo(10) }), pull(2, { createdAt: minutesAgo(50) })])
    ).toMatchObject({
      number: 2,
    })
  })

  it('only works on that one, the others wait', () => {
    const decision = next([pull(1), pull(2), pull(3, { checks: 'pending' })])
    expect(decision).toMatchObject({ kind: 'wait', number: 3 })
  })
})

describe('a pull request that cannot go on', () => {
  it('fails a draft', () => {
    expect(next([pull(1, { draft: true })])).toEqual({
      kind: 'fail',
      number: 1,
      reason: 'draft',
    })
  })

  it('fails one with conflicts, even when it is also behind', () => {
    expect(next([pull(1, { conflicts: true, behind: true })])).toEqual({
      kind: 'fail',
      number: 1,
      reason: 'conflicts',
    })
  })
})

describe('turning on its checks', () => {
  const idle = { labels: ['queue'] }

  it('activates the one whose turn it is, so its checks can start', () => {
    expect(next([pull(1, idle)])).toEqual({ kind: 'activate', number: 1 })
  })

  it('activates before updating, because the update starts the checks', () => {
    expect(next([pull(1, { ...idle, behind: true })])).toEqual({ kind: 'activate', number: 1 })
  })

  it('activates even when it shows checks that passed, they may have been skipped', () => {
    expect(next([pull(1, { ...idle, checks: 'passed' })])).toMatchObject({ kind: 'activate' })
  })

  it('does not activate the pull requests that wait', () => {
    expect(next([pull(1, idle), pull(2)])).toMatchObject({ kind: 'merge', number: 2 })
  })

  it('still fails a draft or one with conflicts without activating it', () => {
    expect(next([pull(1, { ...idle, draft: true })])).toMatchObject({ kind: 'fail' })
    expect(next([pull(1, { ...idle, conflicts: true })])).toMatchObject({ kind: 'fail' })
  })
})

describe('bringing it up to date', () => {
  it('updates it with the base branch when it is behind', () => {
    expect(next([pull(1, { behind: true })])).toEqual({ kind: 'update', number: 1 })
  })

  it('updates it even when its checks passed before, they were for the old base', () => {
    expect(next([pull(1, { behind: true, checks: 'passed' })])).toEqual({
      kind: 'update',
      number: 1,
    })
  })
})

describe('the checks', () => {
  it('merges when they passed, for the commit that was tested', () => {
    expect(next([pull(1, { checks: 'passed', headSha: 'abc123' })])).toEqual({
      kind: 'merge',
      number: 1,
      sha: 'abc123',
    })
  })

  it('fails when they failed', () => {
    expect(next([pull(1, { checks: 'failed' })])).toEqual({
      kind: 'fail',
      number: 1,
      reason: 'checks_failed',
    })
  })

  it('waits while they run', () => {
    expect(next([pull(1, { checks: 'pending' })])).toEqual({
      kind: 'wait',
      number: 1,
      reason: 'checks_running',
    })
  })

  it('waits while they have not started', () => {
    expect(next([pull(1, { checks: 'missing' })])).toEqual({
      kind: 'wait',
      number: 1,
      reason: 'checks_not_started',
    })
  })
})

describe('waiting too long', () => {
  it('fails when the checks run for longer than the timeout', () => {
    const slow = pull(1, { checks: 'pending', headUpdatedAt: minutesAgo(31) })
    expect(next([slow])).toEqual({ kind: 'fail', number: 1, reason: 'timeout' })
  })

  it('fails when the checks never started in that time', () => {
    const silent = pull(1, { checks: 'missing', headUpdatedAt: minutesAgo(31) })
    expect(next([silent])).toEqual({ kind: 'fail', number: 1, reason: 'timeout' })
  })

  it('keeps waiting up to the timeout', () => {
    const inTime = pull(1, { checks: 'pending', headUpdatedAt: minutesAgo(30) })
    expect(next([inTime])).toMatchObject({ kind: 'wait' })
  })

  it('does not time out a pull request whose checks passed', () => {
    const old = pull(1, { checks: 'passed', headUpdatedAt: minutesAgo(500) })
    expect(next([old])).toMatchObject({ kind: 'merge' })
  })

  it('uses the timeout it is given', () => {
    const rules = { ...RULES, ciTimeoutMinutes: 5 }
    const slow = pull(1, { checks: 'pending', headUpdatedAt: minutesAgo(6) })
    expect(decide({ pulls: [slow], now: NOW }, rules)).toMatchObject({ reason: 'timeout' })
  })
})
