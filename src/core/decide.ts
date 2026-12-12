import { nextInTurn } from './queue.js'
import type { Decision, PullRequest, QueueState, Rules } from './types.js'

const MINUTE = 60_000

function decideFor(pull: PullRequest, now: number, rules: Rules): Decision {
  const { number } = pull
  if (pull.draft) return { kind: 'fail', number, reason: 'draft' }
  if (pull.conflicts) return { kind: 'fail', number, reason: 'conflicts' }
  if (!pull.labels.includes(rules.activeLabel)) return { kind: 'activate', number }
  if (pull.behind) return { kind: 'update', number }
  if (pull.checks === 'passed') return { kind: 'merge', number, sha: pull.headSha }
  if (pull.checks === 'failed') return { kind: 'fail', number, reason: 'checks_failed' }
  if (now - pull.headUpdatedAt > rules.ciTimeoutMinutes * MINUTE) {
    return { kind: 'fail', number, reason: 'timeout' }
  }
  const reason = pull.checks === 'pending' ? 'checks_running' : 'checks_not_started'
  return { kind: 'wait', number, reason }
}

export function decide(state: QueueState, rules: Rules): Decision {
  const first = nextInTurn(state.pulls, rules)
  return first ? decideFor(first, state.now, rules) : { kind: 'idle' }
}
