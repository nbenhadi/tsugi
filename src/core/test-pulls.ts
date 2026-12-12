import type { PullRequest, Rules } from './types.js'

export const RULES: Rules = {
  queueLabel: 'queue',
  failedLabel: 'queue: failed',
  activeLabel: 'queue: active',
  priorityLabels: ['priority: urgent', 'priority: high', 'priority: normal', 'priority: low'],
  ciTimeoutMinutes: 30,
}

export const NOW = Date.parse('2026-12-12T12:00:00.000Z')

const MINUTE = 60_000

export function pull(number: number, change: Partial<PullRequest> = {}): PullRequest {
  return {
    number,
    labels: ['queue', 'queue: active'],
    createdAt: NOW - number * 60 * MINUTE,
    headSha: `sha-${number}`,
    headUpdatedAt: NOW - 5 * MINUTE,
    draft: false,
    conflicts: false,
    behind: false,
    checks: 'passed',
    ...change,
  }
}

export function minutesAgo(minutes: number): number {
  return NOW - minutes * MINUTE
}
