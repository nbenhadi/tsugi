import { describe, expect, it } from 'vitest'
import { main } from './cli.js'

function run(args: string[], env: Record<string, string | undefined> = {}) {
  const out: string[] = []
  const err: string[] = []
  const code = main(args, env, { out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const GOOD = { GITHUB_TOKEN: 'github_pat_1234567890abcdef', TSUGI_REPOS: 'nbenhadi/mirror' }

describe('check', () => {
  it('says the configuration is good and shows what it will use', () => {
    const { code, out } = run(['check'], GOOD)
    expect(code).toBe(0)
    expect(out).toContain('nbenhadi/mirror')
    expect(out).toContain('dev')
    expect(out).toContain('squash')
  })

  it('never shows the token, only the end of it', () => {
    const { out } = run(['check'], GOOD)
    expect(out).not.toContain('github_pat_1234567890abcdef')
    expect(out).toContain('cdef')
  })

  it('lists what is wrong and fails', () => {
    const { code, err } = run(['check'], {})
    expect(code).toBe(1)
    expect(err).toContain('GITHUB_TOKEN')
    expect(err).toContain('TSUGI_REPOS')
  })
})

describe('the commands', () => {
  it('tells how to use it when there is no command', () => {
    const { code, out } = run([], GOOD)
    expect(code).toBe(0)
    expect(out).toContain('check')
  })

  it('refuses a command that does not exist', () => {
    const { code, err } = run(['jump'], GOOD)
    expect(code).toBe(2)
    expect(err).toContain('jump')
  })
})
