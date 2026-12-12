import type { Candidate, Rules } from './types.js'

export function rankOf(pull: Candidate, rules: Rules): number {
  const ranks = pull.labels
    .map((label) => rules.priorityLabels.indexOf(label))
    .filter((index) => index !== -1)
  if (ranks.length > 0) return Math.min(...ranks)
  return Math.floor(rules.priorityLabels.length / 2)
}

export function priorityOf(pull: Candidate, rules: Rules): string {
  return rules.priorityLabels[rankOf(pull, rules)] ?? ''
}

export function byTurn(rules: Rules): (a: Candidate, b: Candidate) => number {
  return (a, b) =>
    rankOf(a, rules) - rankOf(b, rules) || a.createdAt - b.createdAt || a.number - b.number
}
