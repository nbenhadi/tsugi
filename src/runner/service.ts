import type { RepoRef } from '../config/env.js'
import type { Rules } from '../core/types.js'
import type { Logger } from '../logger.js'
import type { QueuePort } from './ports.js'
import { tick, type TickReport } from './tick.js'

interface PassInput {
  repos: RepoRef[]
  port: QueuePort
  rules: Rules
  now: () => number
  dryRun: boolean
  log: Logger
}

interface LoopInput extends PassInput {
  pollSeconds: number
  signal: AbortSignal
  sleep(seconds: number): Promise<void>
}

async function pass(input: PassInput): Promise<TickReport[]> {
  const reports: TickReport[] = []
  for (const repo of input.repos) {
    const report = await tick({ ...input, repo, now: input.now() })
    if (report.outcome === 'error') {
      input.log.error(report.error ?? 'unknown error', { repo: `${repo.owner}/${repo.name}` })
    }
    reports.push(report)
  }
  return reports
}

export async function runOnce(input: PassInput): Promise<number> {
  const reports = await pass(input)
  return reports.some((report) => report.outcome === 'error') ? 1 : 0
}

export async function runLoop(input: LoopInput): Promise<void> {
  while (!input.signal.aborted) {
    const reports = await pass(input)
    const asked = reports.map((report) => report.waitSeconds ?? 0)
    await input.sleep(Math.max(input.pollSeconds, ...asked))
  }
}
