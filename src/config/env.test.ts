import { describe, expect, it } from 'vitest'
import { loadConfig } from './env.js'

const MINIMUM = { GITHUB_TOKEN: 'github_pat_secret', TSUGI_REPOS: 'nbenhadi/mirror' }

function loaded(env: Record<string, string | undefined>) {
  const result = loadConfig({ ...MINIMUM, ...env })
  if (!result.ok) throw new Error(`refused: ${result.errors.join('; ')}`)
  return result.config
}

function refused(env: Record<string, string | undefined>): string[] {
  const result = loadConfig(env)
  if (result.ok) throw new Error('it was accepted')
  return result.errors
}

describe('the minimum', () => {
  it('needs only the token and the repositories', () => {
    expect(loadConfig(MINIMUM).ok).toBe(true)
  })

  it('has the defaults of the project when nothing else is given', () => {
    expect(loaded({})).toEqual({
      token: 'github_pat_secret',
      apiUrl: 'https://api.github.com',
      repos: [{ owner: 'nbenhadi', name: 'mirror' }],
      baseBranch: 'dev',
      queueLabel: 'queue',
      failedLabel: 'queue: failed',
      activeLabel: 'queue: active',
      priorityLabels: ['priority: urgent', 'priority: high', 'priority: normal', 'priority: low'],
      mergeMethod: 'squash',
      requiredChecks: ['ci'],
      pollSeconds: 60,
      activePollSeconds: 15,
      ciTimeoutMinutes: 30,
      dryRun: false,
      logLevel: 'info',
      web: undefined,
    })
  })
})

describe('the web page', () => {
  it('is off when there is no port', () => {
    expect(loaded({}).web).toBeUndefined()
    expect(loaded({ TSUGI_WEB_PORT: '' }).web).toBeUndefined()
  })

  it('is on with a port, and open without a password', () => {
    expect(loaded({ TSUGI_WEB_PORT: '8080' }).web).toEqual({ port: 8080, password: undefined })
  })

  it('takes the password', () => {
    const web = loaded({ TSUGI_WEB_PORT: '8080', TSUGI_WEB_PASSWORD: ' secret ' }).web
    expect(web).toEqual({ port: 8080, password: 'secret' })
  })

  it('treats an empty password as none', () => {
    expect(loaded({ TSUGI_WEB_PORT: '8080', TSUGI_WEB_PASSWORD: '' }).web?.password).toBeUndefined()
  })

  it.each(['0', '65536', 'abc', '80.5'])('refuses the port %s', (port) => {
    expect(refused({ ...MINIMUM, TSUGI_WEB_PORT: port })).toEqual([
      expect.stringMatching(/^TSUGI_WEB_PORT/),
    ])
  })
})

describe('what is required', () => {
  it('asks for the token', () => {
    expect(refused({ TSUGI_REPOS: 'a/b' })).toEqual([expect.stringMatching(/^GITHUB_TOKEN/)])
  })

  it('asks for the repositories', () => {
    expect(refused({ GITHUB_TOKEN: 'x' })).toEqual([expect.stringMatching(/^TSUGI_REPOS/)])
  })

  it('names every problem at once', () => {
    expect(refused({})).toHaveLength(2)
  })

  it('treats an empty value as missing', () => {
    expect(refused({ GITHUB_TOKEN: '', TSUGI_REPOS: 'a/b' })).toEqual([
      expect.stringMatching(/^GITHUB_TOKEN/),
    ])
  })
})

describe('the repositories', () => {
  it('reads a list and trims it', () => {
    expect(loaded({ TSUGI_REPOS: ' a/b , c/d ' }).repos).toEqual([
      { owner: 'a', name: 'b' },
      { owner: 'c', name: 'd' },
    ])
  })

  it('keeps each one once', () => {
    expect(loaded({ TSUGI_REPOS: 'a/b,a/b' }).repos).toHaveLength(1)
  })

  it('refuses one that is not owner/name', () => {
    expect(refused({ ...MINIMUM, TSUGI_REPOS: 'mirror' })).toEqual([
      expect.stringMatching(/^TSUGI_REPOS.*owner\/name/),
    ])
    expect(refused({ ...MINIMUM, TSUGI_REPOS: 'a/b/c' })).toHaveLength(1)
  })

  it('refuses an empty list', () => {
    expect(refused({ ...MINIMUM, TSUGI_REPOS: ' , ' })).toHaveLength(1)
  })
})

describe('the labels', () => {
  it('takes the labels that are given', () => {
    const config = loaded({
      TSUGI_QUEUE_LABEL: 'ready',
      TSUGI_FAILED_LABEL: 'ready: failed',
      TSUGI_PRIORITY_LABELS: 'p1, p2 ,p3',
    })
    expect(config.queueLabel).toBe('ready')
    expect(config.failedLabel).toBe('ready: failed')
    expect(config.priorityLabels).toEqual(['p1', 'p2', 'p3'])
  })

  it('refuses a queue label that is the same as the failed label', () => {
    expect(refused({ ...MINIMUM, TSUGI_QUEUE_LABEL: 'x', TSUGI_FAILED_LABEL: 'x' })).toEqual([
      expect.stringMatching(/^TSUGI_FAILED_LABEL/),
    ])
  })

  it('takes the active label that is given', () => {
    expect(loaded({ TSUGI_ACTIVE_LABEL: 'go' }).activeLabel).toBe('go')
  })

  it.each(['TSUGI_QUEUE_LABEL', 'TSUGI_FAILED_LABEL'])(
    'refuses an active label that is the same as %s',
    (name) => {
      const labels = { TSUGI_QUEUE_LABEL: 'a', TSUGI_FAILED_LABEL: 'b' }
      const env = { ...MINIMUM, ...labels, TSUGI_ACTIVE_LABEL: labels[name as keyof typeof labels] }
      expect(refused(env)).toEqual([expect.stringMatching(/^TSUGI_ACTIVE_LABEL/)])
    }
  )

  it('refuses a priority list with a label twice', () => {
    expect(refused({ ...MINIMUM, TSUGI_PRIORITY_LABELS: 'a,b,a' })).toEqual([
      expect.stringMatching(/^TSUGI_PRIORITY_LABELS/),
    ])
  })
})

describe('the merge method', () => {
  it.each(['squash', 'merge', 'rebase'])('accepts %s', (method) => {
    expect(loaded({ TSUGI_MERGE_METHOD: method }).mergeMethod).toBe(method)
  })

  it('refuses another one', () => {
    expect(refused({ ...MINIMUM, TSUGI_MERGE_METHOD: 'fast' })).toEqual([
      expect.stringMatching(/^TSUGI_MERGE_METHOD/),
    ])
  })
})

describe('the numbers', () => {
  it('reads the poll time and the CI timeout', () => {
    const config = loaded({ TSUGI_POLL_SECONDS: '15', TSUGI_CI_TIMEOUT_MINUTES: '5' })
    expect(config.pollSeconds).toBe(15)
    expect(config.ciTimeoutMinutes).toBe(5)
  })

  it('does not poll faster than every 5 seconds', () => {
    expect(refused({ ...MINIMUM, TSUGI_POLL_SECONDS: '1' })).toEqual([
      expect.stringMatching(/^TSUGI_POLL_SECONDS/),
    ])
  })

  it('reads how often it looks while a pull request is going', () => {
    expect(loaded({ TSUGI_ACTIVE_POLL_SECONDS: '10' }).activePollSeconds).toBe(10)
  })

  it('does not look faster than every 5 seconds while a pull request is going either', () => {
    expect(refused({ ...MINIMUM, TSUGI_ACTIVE_POLL_SECONDS: '2' })).toEqual([
      expect.stringMatching(/^TSUGI_ACTIVE_POLL_SECONDS/),
    ])
    expect(refused({ ...MINIMUM, TSUGI_ACTIVE_POLL_SECONDS: 'fast' })).toHaveLength(1)
  })

  it('refuses a number that is not whole', () => {
    expect(refused({ ...MINIMUM, TSUGI_POLL_SECONDS: 'soon' })).toHaveLength(1)
    expect(refused({ ...MINIMUM, TSUGI_CI_TIMEOUT_MINUTES: '2.5' })).toHaveLength(1)
    expect(refused({ ...MINIMUM, TSUGI_CI_TIMEOUT_MINUTES: '0' })).toHaveLength(1)
  })
})

describe('the switches', () => {
  it.each(['true', '1', 'yes', 'TRUE'])('reads %s as on', (value) => {
    expect(loaded({ TSUGI_DRY_RUN: value }).dryRun).toBe(true)
  })

  it.each(['false', '0', 'no'])('reads %s as off', (value) => {
    expect(loaded({ TSUGI_DRY_RUN: value }).dryRun).toBe(false)
  })

  it('refuses a word that is neither', () => {
    expect(refused({ ...MINIMUM, TSUGI_DRY_RUN: 'maybe' })).toEqual([
      expect.stringMatching(/^TSUGI_DRY_RUN/),
    ])
  })
})

describe('the rest', () => {
  it('reads the log level and the API address', () => {
    const config = loaded({
      TSUGI_LOG_LEVEL: 'debug',
      GITHUB_API_URL: 'https://git.example/api/v3',
    })
    expect(config.logLevel).toBe('debug')
    expect(config.apiUrl).toBe('https://git.example/api/v3')
  })

  it('refuses a log level that does not exist and an address that is not one', () => {
    expect(refused({ ...MINIMUM, TSUGI_LOG_LEVEL: 'loud' })).toHaveLength(1)
    expect(refused({ ...MINIMUM, GITHUB_API_URL: 'api.github.com' })).toHaveLength(1)
  })

  it('reads the checks to wait for', () => {
    expect(loaded({ TSUGI_REQUIRED_CHECKS: 'ci, lint' }).requiredChecks).toEqual(['ci', 'lint'])
  })

  it('never puts the token in a message', () => {
    const errors = refused({ GITHUB_TOKEN: 'github_pat_secret', TSUGI_REPOS: 'bad' })
    expect(errors.join(' ')).not.toContain('github_pat_secret')
  })
})
