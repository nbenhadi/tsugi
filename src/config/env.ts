import * as z from 'zod/mini'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type MergeMethod = 'squash' | 'merge' | 'rebase'
export type Env = Record<string, string | undefined>

export interface RepoRef {
  owner: string
  name: string
}

export interface WebConfig {
  port: number
  password: string | undefined
}

export interface Config {
  token: string
  apiUrl: string
  repos: RepoRef[]
  baseBranch: string
  queueLabel: string
  failedLabel: string
  activeLabel: string
  priorityLabels: string[]
  mergeMethod: MergeMethod
  requiredChecks: string[]
  pollSeconds: number
  activePollSeconds: number
  ciTimeoutMinutes: number
  dryRun: boolean
  logLevel: LogLevel
  web: WebConfig | undefined
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; errors: string[] }

const REPO = /^[\w.-]+\/[\w.-]+$/
const TRUE_WORDS = ['true', '1', 'yes']
const FALSE_WORDS = ['false', '0', 'no']
const DEFAULT_PRIORITIES = [
  'priority: urgent',
  'priority: high',
  'priority: normal',
  'priority: low',
]

const orElse =
  (fallback: string) =>
  (value: unknown): unknown =>
    value === undefined || value === '' ? fallback : value

const unset = (value: unknown): unknown => (value === '' ? undefined : value)

function split(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

function before<T extends z.ZodMiniType>(prepare: (value: unknown) => unknown, schema: T) {
  return z.pipe(z.transform(prepare), schema)
}

function required() {
  return before(
    unset,
    z.string({ error: 'is required' }).check(z.trim(), z.minLength(1, 'is required'))
  )
}

function text(fallback: string) {
  return before(orElse(fallback), z.string().check(z.trim(), z.minLength(1, 'is required')))
}

function list(fallback: string[]) {
  return before(orElse(fallback.join(',')), z.pipe(z.string(), z.transform(split)))
}

function whole(minimum: number, fallback: number) {
  return before(
    orElse(String(fallback)),
    z.pipe(
      z.pipe(z.string().check(z.regex(/^\d+$/, 'must be a whole number')), z.transform(Number)),
      z.number().check(z.gte(minimum, `must be at least ${minimum}`))
    )
  )
}

function switchOf(fallback: boolean) {
  return before(
    orElse(String(fallback)),
    z.pipe(
      z.pipe(
        z.pipe(
          z.string(),
          z.transform((value) => value.toLowerCase())
        ),
        z.enum([...TRUE_WORDS, ...FALSE_WORDS], { error: 'must be true or false' })
      ),
      z.transform((value) => TRUE_WORDS.includes(value))
    )
  )
}

function port() {
  return before(
    unset,
    z.optional(
      z.pipe(
        z.pipe(z.string().check(z.regex(/^\d+$/, 'must be a whole number')), z.transform(Number)),
        z
          .number()
          .check(z.gte(1, 'must be from 1 to 65535'), z.lte(65535, 'must be from 1 to 65535'))
      )
    )
  )
}

function secret() {
  return before(unset, z.optional(z.string().check(z.trim(), z.minLength(1))))
}

function choice<const T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) {
  return before(orElse(fallback), z.enum(values, { error: `must be one of ${values.join(', ')}` }))
}

const schema = z.object({
  GITHUB_TOKEN: required(),
  GITHUB_API_URL: before(
    orElse('https://api.github.com'),
    z.url({ error: 'must be a full address' })
  ),
  TSUGI_REPOS: before(
    unset,
    z.pipe(
      z.pipe(z.string({ error: 'is required' }), z.transform(split)),
      z
        .array(z.string().check(z.regex(REPO, 'every repository must be owner/name')))
        .check(z.minLength(1, 'is required'))
    )
  ),
  TSUGI_BASE_BRANCH: text('dev'),
  TSUGI_QUEUE_LABEL: text('queue'),
  TSUGI_FAILED_LABEL: text('queue: failed'),
  TSUGI_ACTIVE_LABEL: text('queue: active'),
  TSUGI_PRIORITY_LABELS: list(DEFAULT_PRIORITIES),
  TSUGI_MERGE_METHOD: choice(['squash', 'merge', 'rebase'], 'squash'),
  TSUGI_REQUIRED_CHECKS: list(['ci']),
  TSUGI_POLL_SECONDS: whole(5, 60),
  TSUGI_ACTIVE_POLL_SECONDS: whole(5, 15),
  TSUGI_CI_TIMEOUT_MINUTES: whole(1, 30),
  TSUGI_DRY_RUN: switchOf(false),
  TSUGI_LOG_LEVEL: choice(['debug', 'info', 'warn', 'error'], 'info'),
  TSUGI_WEB_PORT: port(),
  TSUGI_WEB_PASSWORD: secret(),
})

type Parsed = z.output<typeof schema>

function crossErrors(value: Parsed): string[] {
  const errors: string[] = []
  if (value.TSUGI_FAILED_LABEL === value.TSUGI_QUEUE_LABEL) {
    errors.push('TSUGI_FAILED_LABEL: must not be the same as TSUGI_QUEUE_LABEL')
  }
  const taken = [value.TSUGI_QUEUE_LABEL, value.TSUGI_FAILED_LABEL]
  if (taken.includes(value.TSUGI_ACTIVE_LABEL)) {
    errors.push('TSUGI_ACTIVE_LABEL: must not be the same as the queue or the failed label')
  }
  if (new Set(value.TSUGI_PRIORITY_LABELS).size !== value.TSUGI_PRIORITY_LABELS.length) {
    errors.push('TSUGI_PRIORITY_LABELS: must not repeat a label')
  }
  return errors
}

function repoOf(text: string): RepoRef {
  const [owner = '', name = ''] = text.split('/')
  return { owner, name }
}

export function loadConfig(env: Env): ConfigResult {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map(
        (issue) => `${String(issue.path[0] ?? 'env')}: ${issue.message}`
      ),
    }
  }
  const value = parsed.data
  const errors = crossErrors(value)
  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    config: {
      token: value.GITHUB_TOKEN,
      apiUrl: value.GITHUB_API_URL,
      repos: [...new Set(value.TSUGI_REPOS)].map(repoOf),
      baseBranch: value.TSUGI_BASE_BRANCH,
      queueLabel: value.TSUGI_QUEUE_LABEL,
      failedLabel: value.TSUGI_FAILED_LABEL,
      activeLabel: value.TSUGI_ACTIVE_LABEL,
      priorityLabels: value.TSUGI_PRIORITY_LABELS,
      mergeMethod: value.TSUGI_MERGE_METHOD,
      requiredChecks: value.TSUGI_REQUIRED_CHECKS,
      pollSeconds: value.TSUGI_POLL_SECONDS,
      activePollSeconds: value.TSUGI_ACTIVE_POLL_SECONDS,
      ciTimeoutMinutes: value.TSUGI_CI_TIMEOUT_MINUTES,
      dryRun: value.TSUGI_DRY_RUN,
      logLevel: value.TSUGI_LOG_LEVEL,
      web:
        value.TSUGI_WEB_PORT === undefined
          ? undefined
          : { port: value.TSUGI_WEB_PORT, password: value.TSUGI_WEB_PASSWORD },
    },
  }
}
