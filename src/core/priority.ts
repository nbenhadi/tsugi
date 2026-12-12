import type { PullRequest, Rules } from './types.js'

export function rankOf(pull: PullRequest, rules: Rules): number {
  const ranks = pull.labels
    .map((label) => rules.priorityLabels.indexOf(label))
    .filter((index) => index !== -1)
  if (ranks.length > 0) return Math.min(...ranks)
  return Math.floor(rules.priorityLabels.length / 2)
}

export function byTurn(rules: Rules): (a: PullRequest, b: PullRequest) => number {
  return (a, b) =>
    rankOf(a, rules) - rankOf(b, rules) || a.createdAt - b.createdAt || a.number - b.number
}
