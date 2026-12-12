import { describe, expect, it } from 'vitest'
import { createLogger } from '../logger.js'
import { NOW, RULES, minutesAgo, pull } from '../core/test-pulls.js'
import type { Candidate, FailReason, PullRequest } from '../core/types.js'
import type { MergeOutcome, QueuePort } from './ports.js'
import { failed, ok, type Result } from './result.js'
import { tick } from './tick.js'

const REPO = { owner: 'nbenhadi', name: 'mirror' }

interface Plan {
  open?: Result<Candidate[]>
  loaded?: Result<PullRequest | undefined>
  update?: Result<void>
  activate?: Result<void>
  deactivate?: Result<void>
  merge?: Result<MergeOutcome>
  fail?: Result<void>
}

function fake(plan: Plan) {
  const calls: string[] = []
  const port: QueuePort = {
    listOpen: async () => {
      const open = plan.open ?? ok([])
      if (!open.ok) return open
      return ok(open.value.map((pull) => ({ ...pull, title: `title ${pull.number}` })))
    },
    load: async (_repo, number) => {
      calls.push(`load ${number}`)
      return plan.loaded ?? ok(pull(number))
    },
    update: async (_repo, number, sha) => {
      calls.push(`update ${number} ${sha}`)
      return plan.update ?? ok(undefined)
    },
    activate: async (_repo, number) => {
      calls.push(`activate ${number}`)
      return plan.activate ?? ok(undefined)
    },
    deactivate: async (_repo, number) => {
      calls.push(`deactivate ${number}`)
      return plan.deactivate ?? ok(undefined)
    },
    merge: async (_repo, number, sha) => {
      calls.push(`merge ${number} ${sha}`)
      return plan.merge ?? ok('merged' as const)
    },
    fail: async (_repo, number, reason: FailReason) => {
      calls.push(`fail ${number} ${reason}`)
      return plan.fail ?? ok(undefined)
    },
  }
  return { port, calls }
}

function run(plan: Plan, dryRun = false) {
  const { port, calls } = fake(plan)
  const lines: string[] = []
  const log = createLogger('debug', (line) => lines.push(line))
  return tick({ repo: REPO, port, rules: RULES, now: NOW, dryRun, log }).then((report) => ({
    report,
    calls,
    lines,
  }))
}

describe('when there is nothing to do', () => {
  it('is idle when nobody is in the queue and does not ask for more', async () => {
    const { report, calls } = await run({ open: ok([pull(1, { labels: [] })]) })
    expect(report).toMatchObject({ outcome: 'none', decision: { kind: 'idle' } })
    expect(calls).toEqual([])
  })

  it('waits while the checks run', async () => {
    const { report, calls } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { checks: 'pending' })),
    })
    expect(report).toMatchObject({ outcome: 'none', decision: { kind: 'wait' } })
    expect(calls).toEqual(['load 1'])
  })

  it('only asks for the details of the one whose turn it is', async () => {
    const { calls } = await run({
      open: ok([
        pull(1, { labels: ['queue'], createdAt: minutesAgo(10) }),
        pull(2, { createdAt: minutesAgo(99) }),
      ]),
      loaded: ok(pull(2, { checks: 'pending' })),
    })
    expect(calls).toEqual(['load 2'])
  })

  it('does nothing when GitHub has not worked out yet if it can be merged', async () => {
    const { report, calls } = await run({ open: ok([pull(1)]), loaded: ok(undefined) })
    expect(report.outcome).toBe('not_ready')
    expect(calls).toEqual(['load 1'])
  })
})

describe('what it does', () => {
  it('merges with the commit that was tested', async () => {
    const { report, calls } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { headSha: 'abc' })),
    })
    expect(report.outcome).toBe('done')
    expect(calls).toEqual(['load 1', 'merge 1 abc'])
  })

  it('does not call it a failure when the head changed after the tests', async () => {
    const { report } = await run({ open: ok([pull(1)]), merge: ok('changed') })
    expect(report.outcome).toBe('changed')
  })

  it('updates a pull request that is behind, expecting the head it saw', async () => {
    const { report, calls } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { behind: true, headSha: 'old' })),
    })
    expect(report.outcome).toBe('done')
    expect(calls).toEqual(['load 1', 'update 1 old'])
  })

  it('marks as failed with the reason', async () => {
    const { calls } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { checks: 'failed' })),
    })
    expect(calls).toEqual(['load 1', 'fail 1 checks_failed'])
  })
})

describe('the view of the queue', () => {
  it('is in the report, with the note of what happens to the first', async () => {
    const { report } = await run({
      open: ok([pull(1), pull(2, { createdAt: minutesAgo(900) })]),
      loaded: ok(pull(2, { checks: 'pending' })),
    })
    expect(report.queue.map((item) => [item.number, item.state, item.note])).toEqual([
      [2, 'turn', 'wait: checks_running'],
      [1, 'waiting', ''],
    ])
  })

  it('is empty when the queue could not be read', async () => {
    const { report } = await run({ open: failed('network down') })
    expect(report.queue).toEqual([])
  })

  it('is there when the details failed', async () => {
    const { report } = await run({ open: ok([pull(1)]), loaded: failed('gone') })
    expect(report.queue).toHaveLength(1)
  })
})

describe('the active label', () => {
  it('activates the one in turn when it is not active yet', async () => {
    const { report, calls } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { labels: ['queue'] })),
    })
    expect(report).toMatchObject({ outcome: 'done', decision: { kind: 'activate' } })
    expect(calls).toEqual(['load 1', 'activate 1'])
  })

  it('takes the label from the others that still have it', async () => {
    const { calls } = await run({
      open: ok([
        pull(1, { createdAt: minutesAgo(10) }),
        pull(2, { createdAt: minutesAgo(99) }),
        pull(3, { labels: ['queue'], createdAt: minutesAgo(5) }),
      ]),
      loaded: ok(pull(2, { checks: 'pending' })),
    })
    expect(calls).toEqual(['load 2', 'deactivate 1'])
  })

  it('takes the label even when nobody is in the queue', async () => {
    const stale = pull(4, { labels: ['queue', 'queue: active', 'queue: failed'] })
    const { calls } = await run({ open: ok([stale]) })
    expect(calls).toEqual(['deactivate 4'])
  })

  it('reports an error of taking the label away', async () => {
    const stale = pull(4, { labels: ['queue', 'queue: active', 'queue: failed'] })
    const { report } = await run({ open: ok([stale]), deactivate: failed('nope') })
    expect(report).toMatchObject({ outcome: 'error', error: 'nope' })
  })
})

describe('what it writes in the logs', () => {
  it('writes the failure of a pull request as a warning, so it does not go by as news', async () => {
    const { lines } = await run({
      open: ok([pull(1)]),
      loaded: ok(pull(1, { checks: 'failed' })),
    })
    expect(lines.filter((line) => line.includes(' warn '))).toEqual([
      expect.stringContaining('failed: checks_failed pull=1'),
    ])
    expect(lines.some((line) => line.includes(' info failed'))).toBe(false)
  })

  it('keeps the good news as information', async () => {
    const { lines } = await run({ open: ok([pull(1)]) })
    expect(lines.some((line) => / info merged /.test(line))).toBe(true)
    expect(lines.some((line) => line.includes(' warn '))).toBe(false)
  })

  it('says the repository when it takes the active label away too', async () => {
    const stale = pull(4, { labels: ['queue', 'queue: active', 'queue: failed'] })
    const { lines } = await run({ open: ok([stale]) })
    expect(lines.find((line) => line.includes('deactivated'))).toContain('repo=nbenhadi/mirror')
  })

  it('says the repository in the lines about a pull request', async () => {
    const { lines } = await run({ open: ok([pull(1)]) })
    expect(lines.find((line) => line.includes('merged'))).toContain('repo=nbenhadi/mirror')
  })
})

describe('a dry run', () => {
  it('says what it would do and changes nothing', async () => {
    const { report, calls, lines } = await run({ open: ok([pull(1)]) }, true)
    expect(report.outcome).toBe('dry')
    expect(calls).toEqual(['load 1'])
    expect(lines.join('\n')).toContain('would merge')
  })

  it('does the same for an update and for a failure', async () => {
    const update = await run({ open: ok([pull(1)]), loaded: ok(pull(1, { behind: true })) }, true)
    expect(update.calls).toEqual(['load 1'])
    expect(update.lines.join('\n')).toContain('would update')
    const activate = await run(
      { open: ok([pull(1)]), loaded: ok(pull(1, { labels: ['queue'] })) },
      true
    )
    expect(activate.calls).toEqual(['load 1'])
    expect(activate.lines.join('\n')).toContain('would activate')
    const stale = await run(
      { open: ok([pull(4, { labels: ['queue', 'queue: active', 'queue: failed'] })]) },
      true
    )
    expect(stale.calls).toEqual([])
    expect(stale.lines.join('\n')).toContain('would deactivate')
    const fail = await run({ open: ok([pull(1)]), loaded: ok(pull(1, { draft: true })) }, true)
    expect(fail.calls).toEqual(['load 1'])
    expect(fail.lines.join('\n')).toContain('would fail')
  })
})

describe('when something goes wrong', () => {
  it('reports the error of reading the queue', async () => {
    const { report } = await run({ open: failed('network down') })
    expect(report).toMatchObject({ outcome: 'error', error: 'network down' })
  })

  it('passes on how long GitHub asked to wait', async () => {
    const { report } = await run({ open: failed('rate limited', 90) })
    expect(report).toMatchObject({ outcome: 'error', waitSeconds: 90 })
  })

  it('reports the error of reading a pull request', async () => {
    const { report } = await run({ open: ok([pull(1)]), loaded: failed('gone') })
    expect(report).toMatchObject({ outcome: 'error', error: 'gone' })
  })

  it('reports the error of an action', async () => {
    const { report } = await run({ open: ok([pull(1)]), merge: failed('refused') })
    expect(report).toMatchObject({ outcome: 'error', error: 'refused' })
  })
})
