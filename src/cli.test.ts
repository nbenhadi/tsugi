import { createServer } from 'node:net'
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
    expect(urls[0]).toContain('/repos/nbenhadi/mirror/pulls?state=open&base=dev')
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
    expect(out).toContain('version=0.0.0-test (abc1234)')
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
        if (url.includes('/pulls?')) return new Response(JSON.stringify([issue]), { status: 200 })
        if (url.endsWith('/pulls/5')) return new Response(JSON.stringify(pullBody), { status: 200 })
        if (url.includes('/actions/runs?')) {
          const runs = { workflow_runs: [{ id: 11, created_at: '2026-12-12T11:00:00Z' }] }
          return new Response(JSON.stringify(runs), { status: 200 })
        }
        if (url.includes('/actions/runs/11/jobs')) {
          const jobs = { jobs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] }
          return new Response(JSON.stringify(jobs), { status: 200 })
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

describe('the web page', () => {
  async function freePort(): Promise<number> {
    const probe = createServer()
    await new Promise<void>((resolve) => probe.listen(0, '0.0.0.0', resolve))
    const address = probe.address()
    await new Promise((resolve) => probe.close(resolve))
    return typeof address === 'object' && address ? address.port : 0
  }

  it('is shown by check, without the password', async () => {
    const env = { ...GOOD, TSUGI_WEB_PORT: '8080', TSUGI_WEB_PASSWORD: 'hunter2hunter2' }
    const { out } = await run(['check'], env)
    expect(out).toContain('web page: port 8080, with a password')
    expect(out).not.toContain('hunter2')
  })

  it('says it is off when there is no port', async () => {
    expect((await run(['check'], GOOD)).out).toContain('web page: off')
  })

  it('serves the queue and the logs while it runs', async () => {
    const port = await freePort()
    const stop = new AbortController()
    let seen: unknown
    const deps: Deps = {
      signal: stop.signal,
      fetch: async () => new Response('[]', { status: 200 }),
      sleep: async () => {
        seen = await (await fetch(`http://127.0.0.1:${port}/api/status`)).json()
        stop.abort()
      },
    }
    const { code } = await run(['start'], { ...GOOD, TSUGI_WEB_PORT: String(port) }, deps)
    expect(code).toBe(0)
    expect(seen).toMatchObject({
      repos: [{ name: 'nbenhadi/mirror', lastPass: { outcome: 'none' } }],
      logs: expect.arrayContaining([expect.objectContaining({ level: 'info' })]),
    })
  })

  it('does not open a port with once', async () => {
    const port = await freePort()
    const deps: Deps = { fetch: async () => new Response('[]', { status: 200 }) }
    await run(['once'], { ...GOOD, TSUGI_WEB_PORT: String(port) }, deps)
    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow()
  })

  it('stops with an error when the port is taken', async () => {
    const taken = createServer()
    await new Promise<void>((resolve) => taken.listen(0, '0.0.0.0', resolve))
    const address = taken.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const deps: Deps = { fetch: async () => new Response('[]', { status: 200 }) }
    const { code, err } = await run(['start'], { ...GOOD, TSUGI_WEB_PORT: String(port) }, deps)
    taken.close()
    expect(code).toBe(1)
    expect(err).toContain('could not open port')
  })
})
