export type ChecksState = 'passed' | 'failed' | 'pending' | 'missing'

export interface PullRequest {
  number: number
  labels: string[]
  createdAt: number
  headSha: string
  headUpdatedAt: number
  draft: boolean
  conflicts: boolean
  behind: boolean
  checks: ChecksState
}

export type Candidate = Pick<PullRequest, 'number' | 'labels' | 'createdAt'>

export interface Rules {
  queueLabel: string
  failedLabel: string
  activeLabel: string
  priorityLabels: string[]
  ciTimeoutMinutes: number
}

export interface QueueState {
  pulls: PullRequest[]
  now: number
}

export type FailReason = 'draft' | 'conflicts' | 'checks_failed' | 'timeout'
export type WaitReason = 'checks_running' | 'checks_not_started'

export type Decision =
  | { kind: 'idle' }
  | { kind: 'activate'; number: number }
  | { kind: 'update'; number: number }
  | { kind: 'wait'; number: number; reason: WaitReason }
  | { kind: 'merge'; number: number; sha: string }
  | { kind: 'fail'; number: number; reason: FailReason }
