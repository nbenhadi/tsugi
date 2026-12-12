import { byTurn, priorityOf } from './priority.js'
import { isQueued } from './queue.js'
import type { Candidate, Rules } from './types.js'

export type QueueState = 'turn' | 'waiting' | 'failed'

export interface QueueItem {
  number: number
  title: string
  position: number
  state: QueueState
  active: boolean
  priority: string
  createdAt: number
  note: string
}

export type Listed = Candidate & { title: string }

function itemOf(pull: Listed, rules: Rules, position: number, state: QueueState, note: string) {
  return {
    number: pull.number,
    title: pull.title,
    position,
    state,
    active: pull.labels.includes(rules.activeLabel),
    priority: priorityOf(pull, rules),
    createdAt: pull.createdAt,
    note,
  }
}

export function buildQueueView(
  pulls: Listed[],
  rules: Rules,
  noteOfFirst: string | undefined
): QueueItem[] {
  const queued = pulls.filter((pull) => isQueued(pull, rules)).sort(byTurn(rules))
  const failed = pulls.filter(
    (pull) => !isQueued(pull, rules) && pull.labels.includes(rules.failedLabel)
  )
  return [
    ...queued.map((pull, index) =>
      itemOf(
        pull,
        rules,
        index + 1,
        index === 0 ? 'turn' : 'waiting',
        index === 0 ? (noteOfFirst ?? '') : ''
      )
    ),
    ...failed.sort(byTurn(rules)).map((pull) => itemOf(pull, rules, 0, 'failed', '')),
  ]
}
