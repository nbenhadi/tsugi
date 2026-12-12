import { parseArgs } from 'node:util'
import { loadConfig, type Config, type Env } from './config/env.js'

export interface Output {
  out(line: string): void
  err(line: string): void
}

const USAGE = ['Usage: tsugi <command>', '', 'Commands:', '  check   check the configuration']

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

export function main(argv: string[], env: Env, output: Output): number {
  const { positionals } = parseArgs({ args: argv, allowPositionals: true, options: {} })
  const [command] = positionals
  if (command === undefined) {
    for (const line of USAGE) output.out(line)
    return 0
  }
  if (command === 'check') return check(env, output)
  output.err(`unknown command: ${command}`)
  return 2
}
