import { byTurn } from './priority.js'
import type { Candidate, Rules } from './types.js'

export function isQueued(pull: Candidate, rules: Rules): boolean {
  return pull.labels.includes(rules.queueLabel) && !pull.labels.includes(rules.failedLabel)
}

export function staleActive<T extends Candidate>(
  pulls: T[],
  inTurn: Candidate | undefined,
  rules: Rules
): T[] {
  return pulls.filter(
    (pull) => pull.labels.includes(rules.activeLabel) && pull.number !== inTurn?.number
  )
}

export function nextInTurn<T extends Candidate>(pulls: T[], rules: Rules): T | undefined {
  return pulls.filter((pull) => isQueued(pull, rules)).sort(byTurn(rules))[0]
}
