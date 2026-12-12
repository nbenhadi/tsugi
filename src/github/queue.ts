import type { RepoRef } from '../config/env.js'
import type { FailReason, PullRequest } from '../core/types.js'
import type { Listed } from '../core/view.js'
import { failMessage } from '../messages.js'
import type { MergeOutcome, QueuePort } from '../runner/ports.js'
import { failed, ok, type Result } from '../runner/result.js'
import { checksState, type CheckRun } from './checks.js'
import type { Client } from './client.js'
import { isJson, jsonOf, labelsOf, listOf, textOf, timeOf } from './shape.js'

interface QueueOptions {
  queueLabel: string
  failedLabel: string
  activeLabel: string
  mergeMethod: 'squash' | 'merge' | 'rebase'
  requiredChecks: string[]
  ciTimeoutMinutes: number
}

interface Cached {
  etag: string
  pulls: Listed[]
}

function toListed(raw: unknown): Listed[] {
  const item = jsonOf(raw)
  if (!isJson(item.pull_request)) return []
  return [
    {
      number: Number(item.number),
      title: textOf(item.title),
      labels: labelsOf(item.labels),
      createdAt: timeOf(item.created_at),
    },
  ]
}

function toRuns(body: unknown): CheckRun[] {
  return listOf(jsonOf(body).check_runs).map((raw) => {
    const run = jsonOf(raw)
    const conclusion = typeof run.conclusion === 'string' ? run.conclusion : null
    return { name: textOf(run.name), status: textOf(run.status), conclusion }
  })
}

function problem<T>(result: Result<T>): Result<never> | undefined {
  if (result.ok) return undefined
  return failed(result.error, result.waitSeconds)
}

export function createGithubQueue(client: Client, options: QueueOptions): QueuePort {
  const cache = new Map<string, Cached>()

  async function listOpen(repo: RepoRef): Promise<Result<Listed[]>> {
    const key = `${repo.owner}/${repo.name}`
    const path = `/repos/${key}/issues?state=open&labels=${encodeURIComponent(options.queueLabel)}&per_page=100`
    const known = cache.get(key)
    const reply = await client.get(path, known?.etag)
    if (!reply.ok) return reply
    if (reply.value.status === 304) {
      return known ? ok(known.pulls) : failed('github said nothing changed before a first answer')
    }
    if (!Array.isArray(reply.value.body)) return failed('github did not answer with a list')
    const pulls = reply.value.body.flatMap(toListed)
    if (reply.value.etag) cache.set(key, { etag: reply.value.etag, pulls })
    return ok(pulls)
  }

  async function load(repo: RepoRef, number: number): Promise<Result<PullRequest | undefined>> {
    const base = `/repos/${repo.owner}/${repo.name}`
    const pull = await client.get(`${base}/pulls/${number}`)
    if (!pull.ok) return pull
    const body = jsonOf(pull.value.body)
    if (body.mergeable === null || body.mergeable === undefined) return ok(undefined)
    const sha = textOf(jsonOf(body.head).sha)
    const commit = await client.get(`${base}/commits/${sha}`)
    if (!commit.ok) return commit
    const runs = await client.get(`${base}/commits/${sha}/check-runs?per_page=100`)
    if (!runs.ok) return runs
    const state = textOf(body.mergeable_state)
    return ok({
      number,
      labels: labelsOf(body.labels),
      createdAt: timeOf(body.created_at),
      headSha: sha,
      headUpdatedAt: timeOf(jsonOf(jsonOf(jsonOf(commit.value.body).commit).committer).date),
      draft: body.draft === true,
      conflicts: body.mergeable === false || state === 'dirty',
      behind: state === 'behind',
      checks: checksState(toRuns(runs.value.body), options.requiredChecks),
    })
  }

  async function update(repo: RepoRef, number: number, expectedSha: string): Promise<Result<void>> {
    const path = `/repos/${repo.owner}/${repo.name}/pulls/${number}/update-branch`
    const reply = await client.send('PUT', path, { expected_head_sha: expectedSha })
    if (!reply.ok) return reply
    const { status } = reply.value
    if (status === 202 || status === 422) return ok(undefined)
    return failed(`update of ${number} refused with ${status}`)
  }

  async function merge(repo: RepoRef, number: number, sha: string): Promise<Result<MergeOutcome>> {
    const path = `/repos/${repo.owner}/${repo.name}/pulls/${number}/merge`
    const reply = await client.send('PUT', path, { sha, merge_method: options.mergeMethod })
    if (!reply.ok) return reply
    const { status, body } = reply.value
    if (status === 200) return ok('merged')
    if (status === 409) return ok('changed')
    return failed(`merge of ${number} refused with ${status}: ${textOf(jsonOf(body).message)}`)
  }

  async function activate(repo: RepoRef, number: number): Promise<Result<void>> {
    const path = `/repos/${repo.owner}/${repo.name}/issues/${number}/labels`
    const reply = await client.send('POST', path, { labels: [options.activeLabel] })
    return reply.ok ? ok(undefined) : reply
  }

  async function deactivate(repo: RepoRef, number: number): Promise<Result<void>> {
    const label = encodeURIComponent(options.activeLabel)
    const path = `/repos/${repo.owner}/${repo.name}/issues/${number}/labels/${label}`
    const reply = await client.send('DELETE', path)
    if (!reply.ok) return reply
    const { status } = reply.value
    if (status === 404 || (status >= 200 && status < 300)) return ok(undefined)
    return failed(`removing the label of ${number} refused with ${status}`)
  }

  async function fail(repo: RepoRef, number: number, reason: FailReason): Promise<Result<void>> {
    const base = `/repos/${repo.owner}/${repo.name}/issues/${number}`
    const label = await client.send('POST', `${base}/labels`, { labels: [options.failedLabel] })
    const labelProblem = problem(label)
    if (labelProblem) return labelProblem
    const cleared = await deactivate(repo, number)
    if (!cleared.ok) return cleared
    const comment = await client.send('POST', `${base}/comments`, {
      body: failMessage(reason, options),
    })
    return comment.ok ? ok(undefined) : comment
  }

  return { listOpen, load, update, activate, deactivate, merge, fail }
}
