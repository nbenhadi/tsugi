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
  clock?: () => number
  onPass?: (repo: string, report: TickReport, durationMs: number) => void
}

interface LoopInput extends PassInput {
  pollSeconds: number
  activePollSeconds: number
  signal: AbortSignal
  sleep(seconds: number): Promise<void>
}

async function pass(input: PassInput): Promise<TickReport[]> {
  const reports: TickReport[] = []
  const clock = input.clock ?? Date.now
  for (const repo of input.repos) {
    const name = `${repo.owner}/${repo.name}`
    const started = clock()
    const report = await tick({ ...input, repo, now: input.now() })
    if (report.outcome === 'error') {
      input.log.error(report.error ?? 'unknown error', { repo: name })
    }
    input.onPass?.(name, report, clock() - started)
    reports.push(report)
  }
  return reports
}

function isBusy(report: TickReport): boolean {
  if (report.outcome === 'error') return false
  return report.decision !== undefined && report.decision.kind !== 'idle'
}

export async function runOnce(input: PassInput): Promise<number> {
  const reports = await pass(input)
  return reports.some((report) => report.outcome === 'error') ? 1 : 0
}

export async function runLoop(input: LoopInput): Promise<void> {
  while (!input.signal.aborted) {
    const reports = await pass(input)
    const asked = reports.map((report) => report.waitSeconds ?? 0)
    const normal = reports.some(isBusy)
      ? Math.min(input.pollSeconds, input.activePollSeconds)
      : input.pollSeconds
    await input.sleep(Math.max(normal, ...asked))
  }
}
