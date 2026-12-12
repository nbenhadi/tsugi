import type { RepoRef } from '../config/env.js'
import type { FailReason, PullRequest } from '../core/types.js'
import type { Listed } from '../core/view.js'
import type { Result } from './result.js'

export type { Listed } from '../core/view.js'

export type MergeOutcome = 'merged' | 'changed'

export interface QueuePort {
  listOpen(repo: RepoRef): Promise<Result<Listed[]>>
  load(repo: RepoRef, number: number): Promise<Result<PullRequest | undefined>>
  update(repo: RepoRef, number: number, expectedSha: string): Promise<Result<void>>
  merge(repo: RepoRef, number: number, sha: string): Promise<Result<MergeOutcome>>
  activate(repo: RepoRef, number: number): Promise<Result<void>>
  deactivate(repo: RepoRef, number: number): Promise<Result<void>>
  fail(repo: RepoRef, number: number, reason: FailReason): Promise<Result<void>>
}
