import { describe, expect, it } from 'vitest'
import { NOW, RULES, pull } from '../core/test-pulls.js'
import { createLogger } from '../logger.js'
import type { QueuePort } from './ports.js'
import { failed, ok, type Result } from './result.js'
import { runLoop, runOnce } from './service.js'
import type { Candidate, PullRequest } from '../core/types.js'

const REPOS = [
  { owner: 'o', name: 'a' },
  { owner: 'o', name: 'b' },
]

function setup(
  open: (repo: string) => Result<Candidate[]> = () => ok([]),
  checks: PullRequest['checks'] = 'passed'
) {
  const seen: string[] = []
  const lines: string[] = []
  const port: QueuePort = {
    listOpen: async (repo) => {
      seen.push(`${repo.owner}/${repo.name}`)
      const result = open(repo.name)
      if (!result.ok) return result
      return ok(result.value.map((pull) => ({ ...pull, title: 'title' })))
    },
    load: async (_repo, number) => ok(pull(number, { checks })),
    update: async () => ok(undefined),
    activate: async () => ok(undefined),
    deactivate: async () => ok(undefined),
    merge: async () => ok('merged'),
    fail: async () => ok(undefined),
  }
  const log = createLogger('debug', (line) => lines.push(line))
  return { port, seen, lines, log }
}

const base = { rules: RULES, now: () => NOW, dryRun: false }

describe('runOnce', () => {
  it('goes through every repository and returns 0', async () => {
    const { port, seen, log } = setup()
    const code = await runOnce({ ...base, repos: REPOS, port, log })
    expect(seen).toEqual(['o/a', 'o/b'])
    expect(code).toBe(0)
  })

  it('returns 1 when a repository had an error, and still does the others', async () => {
    const { port, seen, log, lines } = setup((name) => (name === 'a' ? failed('boom') : ok([])))
    const code = await runOnce({ ...base, repos: REPOS, port, log })
    expect(code).toBe(1)
    expect(seen).toEqual(['o/a', 'o/b'])
    expect(lines.join('\n')).toContain('boom')
  })
})

describe('onPass', () => {
  it('tells how each repository went and how long it took', async () => {
    const { port, log } = setup((name) => (name === 'a' ? failed('boom') : ok([])))
    const passes: [string, string, number][] = []
    const times = [100, 150, 150, 400]
    await runOnce({
      ...base,
      repos: REPOS,
      port,
      log,
      clock: () => times.shift() ?? 0,
      onPass: (repo, report, ms) => passes.push([repo, report.outcome, ms]),
    })
    expect(passes).toEqual([
      ['o/a', 'error', 50],
      ['o/b', 'none', 250],
    ])
  })
})

describe('how long runLoop waits', () => {
  async function waits(
    setupArgs: Parameters<typeof setup>,
    input: { pollSeconds: number; activePollSeconds: number }
  ): Promise<number[]> {
    const { port, log } = setup(...setupArgs)
    const stop = new AbortController()
    const seen: number[] = []
    await runLoop({
      ...base,
      repos: [REPOS[0] ?? { owner: 'o', name: 'a' }],
      port,
      log,
      ...input,
      signal: stop.signal,
      sleep: async (seconds) => {
        seen.push(seconds)
        stop.abort()
      },
    })
    return seen
  }

  const queued = () => ok([pull(1)])

  it('looks again soon while a pull request is waiting for its checks', async () => {
    expect(await waits([queued, 'pending'], { pollSeconds: 60, activePollSeconds: 15 })).toEqual([
      15,
    ])
  })

  it('looks again soon after it did something', async () => {
    expect(await waits([queued, 'passed'], { pollSeconds: 60, activePollSeconds: 15 })).toEqual([
      15,
    ])
  })

  it('takes its time when there is nobody in the queue', async () => {
    expect(await waits([], { pollSeconds: 60, activePollSeconds: 15 })).toEqual([60])
  })

  it('never waits more than the normal time because the other one is longer', async () => {
    expect(await waits([queued, 'pending'], { pollSeconds: 20, activePollSeconds: 90 })).toEqual([
      20,
    ])
  })

  it('waits as long as GitHub asked when that is longer than both', async () => {
    const limited = () => failed('rate limited', 300)
    expect(await waits([limited], { pollSeconds: 60, activePollSeconds: 15 })).toEqual([300])
  })
})

describe('runLoop', () => {
  it('repeats every poll interval until it is told to stop', async () => {
    const { port, seen, log } = setup()
    const stop = new AbortController()
    const waits: number[] = []
    await runLoop({
      ...base,
      repos: [REPOS[0] ?? { owner: 'o', name: 'a' }],
      port,
      log,
      pollSeconds: 60,
      activePollSeconds: 15,
      signal: stop.signal,
      sleep: async (seconds) => {
        waits.push(seconds)
        if (waits.length === 3) stop.abort()
      },
    })
    expect(seen).toHaveLength(3)
    expect(waits).toEqual([60, 60, 60])
  })

  it('waits as long as GitHub asked when it is longer', async () => {
    const { port, log } = setup(() => failed('rate limited', 300))
    const stop = new AbortController()
    const waits: number[] = []
    await runLoop({
      ...base,
      repos: [REPOS[0] ?? { owner: 'o', name: 'a' }],
      port,
      log,
      pollSeconds: 60,
      activePollSeconds: 15,
      signal: stop.signal,
      sleep: async (seconds) => {
        waits.push(seconds)
        stop.abort()
      },
    })
    expect(waits).toEqual([300])
  })

  it('does not start when it was already told to stop', async () => {
    const { port, seen, log } = setup()
    const stop = new AbortController()
    stop.abort()
    await runLoop({
      ...base,
      repos: REPOS,
      port,
      log,
      pollSeconds: 60,
      activePollSeconds: 15,
      signal: stop.signal,
      sleep: async () => undefined,
    })
    expect(seen).toEqual([])
  })

  it('keeps going after an error', async () => {
    let calls = 0
    const { port, log } = setup(() => (calls++ === 0 ? failed('boom') : ok([])))
    const stop = new AbortController()
    let sleeps = 0
    await runLoop({
      ...base,
      repos: [REPOS[0] ?? { owner: 'o', name: 'a' }],
      port,
      log,
      pollSeconds: 5,
      activePollSeconds: 5,
      signal: stop.signal,
      sleep: async () => {
        if (++sleeps === 2) stop.abort()
      },
    })
    expect(calls).toBe(2)
  })
})
