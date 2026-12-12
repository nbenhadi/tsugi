import { describe, expect, it } from 'vitest'
import { main, type Deps } from './cli.js'

async function run(args: string[], env: Record<string, string | undefined> = {}, deps: Deps = {}) {
  const out: string[] = []
  const err: string[] = []
  const code = await main(
    args,
    env,
    { out: (line) => out.push(line), err: (line) => err.push(line) },
    deps
  )
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const GOOD = { GITHUB_TOKEN: 'github_pat_1234567890abcdef', TSUGI_REPOS: 'nbenhadi/mirror' }

describe('check', () => {
  it('says the configuration is good and shows what it will use', async () => {
    const { code, out } = await run(['check'], GOOD)
    expect(code).toBe(0)
    expect(out).toContain('nbenhadi/mirror')
    expect(out).toContain('dev')
    expect(out).toContain('squash')
  })

  it('never shows the token, only the end of it', async () => {
    const { out } = await run(['check'], GOOD)
    expect(out).not.toContain('github_pat_1234567890abcdef')
    expect(out).toContain('cdef')
  })

  it('lists what is wrong and fails', async () => {
    const { code, err } = await run(['check'], {})
    expect(code).toBe(1)
    expect(err).toContain('GITHUB_TOKEN')
    expect(err).toContain('TSUGI_REPOS')
  })
})

describe('the commands', () => {
  it('tells how to use it when there is no command', async () => {
    const { code, out } = await run([], GOOD)
    expect(code).toBe(0)
    expect(out).toContain('check')
  })

  it('refuses a command that does not exist', async () => {
    const { code, err } = await run(['jump'], GOOD)
    expect(code).toBe(2)
    expect(err).toContain('jump')
  })
})

describe('once', () => {
  function emptyQueue(): { deps: Deps; urls: string[] } {
    const urls: string[] = []
    const send: NonNullable<Deps['fetch']> = async (url) => {
      urls.push(url)
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return { deps: { fetch: send }, urls }
  }

  it('goes through each repository and exits with 0', async () => {
    const { deps, urls } = emptyQueue()
    const env = { ...GOOD, TSUGI_REPOS: 'nbenhadi/mirror,nbenhadi/tsugi' }
    const { code } = await run(['once'], env, deps)
    expect(code).toBe(0)
    expect(urls).toHaveLength(2)
    expect(urls[0]).toContain('/repos/nbenhadi/mirror/issues')
  })

  it('exits with 1 when GitHub fails', async () => {
    const deps: Deps = {
      fetch: async () => new Response('{"message":"Bad credentials"}', { status: 401 }),
    }
    const { code, out } = await run(['once'], GOOD, deps)
    expect(code).toBe(1)
    expect(out).toContain('Bad credentials')
  })

  it('shows the configuration errors and does not call GitHub', async () => {
    const { deps, urls } = emptyQueue()
    const { code, err } = await run(['once'], {}, deps)
    expect(code).toBe(1)
    expect(err).toContain('GITHUB_TOKEN')
    expect(urls).toEqual([])
  })
})

describe('start', () => {
  it('keeps going until it is told to stop', async () => {
    const stop = new AbortController()
    let passes = 0
    const deps: Deps = {
      signal: stop.signal,
      fetch: async () => {
        passes++
        return new Response('[]', { status: 200 })
      },
      sleep: async () => {
        if (passes === 2) stop.abort()
      },
    }
    const { code, out } = await run(['start'], GOOD, deps)
    expect(code).toBe(0)
    expect(passes).toBe(2)
    expect(out).toContain('started')
    expect(out).toContain('stopped')
  })
})

describe('dry run', () => {
  it('can be turned on with the flag', async () => {
    const calls: string[] = []
    const issue = {
      number: 5,
      created_at: '2026-12-10T10:00:00Z',
      labels: [{ name: 'queue' }],
      pull_request: {},
    }
    const pullBody = {
      mergeable: true,
      mergeable_state: 'clean',
      draft: false,
      head: { sha: 'abc' },
      labels: [{ name: 'queue' }, { name: 'queue: active' }],
    }
    const deps: Deps = {
      fetch: async (url, init) => {
        calls.push(`${init.method} ${url}`)
        if (url.includes('/issues?')) return new Response(JSON.stringify([issue]), { status: 200 })
        if (url.endsWith('/pulls/5')) return new Response(JSON.stringify(pullBody), { status: 200 })
        if (url.includes('/check-runs')) {
          const runs = { check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] }
          return new Response(JSON.stringify(runs), { status: 200 })
        }
        return new Response('{"commit":{"committer":{"date":"2026-12-12T11:00:00Z"}}}', {
          status: 200,
        })
      },
    }
    const { code, out } = await run(['once', '--dry-run'], GOOD, deps)
    expect(code).toBe(0)
    expect(out).toContain('would merge')
    expect(calls.some((call) => call.startsWith('PUT'))).toBe(false)
  })
})
