import type { Decision } from './types.js'

export function describeDecision(decision: Decision): string {
  if (decision.kind === 'wait' || decision.kind === 'fail') {
    return `${decision.kind}: ${decision.reason}`
  }
  return decision.kind
}
