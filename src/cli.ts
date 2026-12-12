import { parseArgs } from 'node:util'
import { loadConfig, type Config, type Env } from './config/env.js'
import { createClient, type FetchLike } from './github/client.js'
import { createGithubQueue } from './github/queue.js'
import { createLogger } from './logger.js'
import { runLoop, runOnce } from './runner/service.js'

export interface Output {
  out(line: string): void
  err(line: string): void
}

export interface Deps {
  fetch?: FetchLike
  signal?: AbortSignal
  sleep?(seconds: number, signal: AbortSignal): Promise<void>
}

const USAGE = [
  'Usage: tsugi <command> [--dry-run]',
  '',
  'Commands:',
  '  check   check the configuration',
  '  once    go through the queue one time',
  '  start   keep going through the queue',
]

function sleepFor(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, seconds * 1000)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

function hide(token: string): string {
  return token.length < 12 ? '****' : `****${token.slice(-4)}`
}

function describe(config: Config): string[] {
  return [
    `token: ${hide(config.token)}`,
    `repositories: ${config.repos.map((repo) => `${repo.owner}/${repo.name}`).join(', ')}`,
    `base branch: ${config.baseBranch}`,
    `queue label: ${config.queueLabel}`,
    `failed label: ${config.failedLabel}`,
    `active label: ${config.activeLabel}`,
    `priority labels: ${config.priorityLabels.join(', ')}`,
    `merge method: ${config.mergeMethod}`,
    `required checks: ${config.requiredChecks.join(', ')}`,
    `poll every: ${config.pollSeconds} seconds`,
    `CI timeout: ${config.ciTimeoutMinutes} minutes`,
    `dry run: ${config.dryRun ? 'yes' : 'no'}`,
  ]
}

function check(env: Env, output: Output): number {
  const result = loadConfig(env)
  if (!result.ok) {
    for (const error of result.errors) output.err(error)
    return 1
  }
  output.out('the configuration is good')
  for (const line of describe(result.config)) output.out(line)
  return 0
}

function build(config: Config, output: Output, deps: Deps) {
  const client = createClient({
    token: config.token,
    apiUrl: config.apiUrl,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  })
  return {
    repos: config.repos,
    port: createGithubQueue(client, config),
    rules: config,
    now: () => Date.now(),
    log: createLogger(config.logLevel, (line) => output.out(line)),
  }
}

async function work(command: string, config: Config, output: Output, deps: Deps): Promise<number> {
  const input = { ...build(config, output, deps), dryRun: config.dryRun }
  if (command === 'once') return runOnce(input)
  const signal = deps.signal ?? new AbortController().signal
  const sleep = deps.sleep ?? sleepFor
  input.log.info('started', { repos: config.repos.length, dryRun: config.dryRun })
  await runLoop({
    ...input,
    pollSeconds: config.pollSeconds,
    signal,
    sleep: (seconds) => sleep(seconds, signal),
  })
  input.log.info('stopped')
  return 0
}

export async function main(
  argv: string[],
  env: Env,
  output: Output,
  deps: Deps = {}
): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean' } },
  })
  const [command] = positionals
  if (command === undefined) {
    for (const line of USAGE) output.out(line)
    return 0
  }
  if (command === 'check') return check(env, output)
  if (command !== 'once' && command !== 'start') {
    output.err(`unknown command: ${command}`)
    return 2
  }
  const result = loadConfig(env)
  if (!result.ok) {
    for (const error of result.errors) output.err(error)
    return 1
  }
  const dryRun = values['dry-run'] === true || result.config.dryRun
  return work(command, { ...result.config, dryRun }, output, deps)
}
