import type { RepoRef } from '../config/env.js'
import { decide } from '../core/decide.js'
import { describeDecision } from '../core/describe.js'
import { nextInTurn, staleActive } from '../core/queue.js'
import type { Candidate, Decision, Rules } from '../core/types.js'
import { buildQueueView, type Listed, type QueueItem } from '../core/view.js'
import type { Logger } from '../logger.js'
import type { QueuePort } from './ports.js'

export type TickOutcome = 'none' | 'not_ready' | 'done' | 'changed' | 'dry' | 'error'

interface Step {
  outcome: TickOutcome
  decision?: Decision
  error?: string
  waitSeconds?: number
}

export interface TickReport extends Step {
  queue: QueueItem[]
}

interface TickInput {
  repo: RepoRef
  port: QueuePort
  rules: Rules
  now: number
  dryRun: boolean
  log: Logger
}

function problem(error: string, waitSeconds?: number): Step {
  return waitSeconds === undefined
    ? { outcome: 'error', error }
    : { outcome: 'error', error, waitSeconds }
}

const DONE: Record<'activate' | 'update', string> = { activate: 'activated', update: 'updated' }

async function act(input: TickInput, decision: Decision, sha: string): Promise<Step> {
  const { repo, port, log } = input
  if (decision.kind === 'idle' || decision.kind === 'wait') return { outcome: 'none', decision }
  const where = { pull: decision.number, repo: `${repo.owner}/${repo.name}` }
  if (input.dryRun) {
    log.info(`would ${decision.kind}`, where)
    return { outcome: 'dry', decision }
  }
  if (decision.kind === 'merge') {
    const merged = await port.merge(repo, decision.number, decision.sha)
    if (!merged.ok) return problem(merged.error, merged.waitSeconds)
    log.info(merged.value === 'merged' ? 'merged' : 'head changed, merge skipped', where)
    return { outcome: merged.value === 'merged' ? 'done' : 'changed', decision }
  }
  const done =
    decision.kind === 'fail'
      ? await port.fail(repo, decision.number, decision.reason)
      : await (decision.kind === 'activate'
          ? port.activate(repo, decision.number)
          : port.update(repo, decision.number, sha))
  if (!done.ok) return problem(done.error, done.waitSeconds)
  if (decision.kind === 'fail') log.warn(`failed: ${decision.reason}`, where)
  else log.info(DONE[decision.kind], where)
  return { outcome: 'done', decision }
}

async function evaluate(input: TickInput, first: Candidate | undefined): Promise<Step> {
  const { repo, port, rules, now, log } = input
  if (!first) {
    log.debug('the queue is empty', { repo: `${repo.owner}/${repo.name}` })
    return { outcome: 'none', decision: { kind: 'idle' } }
  }
  const loaded = await port.load(repo, first.number)
  if (!loaded.ok) return problem(loaded.error, loaded.waitSeconds)
  if (!loaded.value) {
    log.debug('not ready yet', { pull: first.number })
    return { outcome: 'not_ready' }
  }
  const decision = decide({ pulls: [loaded.value], now }, rules)
  log.debug(`decision: ${decision.kind}`, { pull: first.number })
  return act(input, decision, loaded.value.headSha)
}

async function sweep(input: TickInput, stale: Candidate[]): Promise<Step | undefined> {
  const name = `${input.repo.owner}/${input.repo.name}`
  for (const pull of stale) {
    if (input.dryRun) {
      input.log.info('would deactivate', { pull: pull.number, repo: name })
      continue
    }
    const cleared = await input.port.deactivate(input.repo, pull.number)
    if (!cleared.ok) return problem(cleared.error, cleared.waitSeconds)
    input.log.info('deactivated', { pull: pull.number, repo: name })
  }
  return undefined
}

async function work(input: TickInput, open: Listed[]): Promise<Step> {
  const first = nextInTurn(open, input.rules)
  const step = await evaluate(input, first)
  if (step.outcome === 'error') return step
  return (await sweep(input, staleActive(open, first, input.rules))) ?? step
}

export async function tick(input: TickInput): Promise<TickReport> {
  const open = await input.port.listOpen(input.repo)
  if (!open.ok) return { ...problem(open.error, open.waitSeconds), queue: [] }
  const step = await work(input, open.value)
  const note = step.decision ? describeDecision(step.decision) : ''
  return { ...step, queue: buildQueueView(open.value, input.rules, note) }
}
