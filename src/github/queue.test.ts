import { describe, expect, it } from 'vitest'
import { failed, ok, type Result } from '../runner/result.js'
import type { Client, Reply } from './client.js'
import { createGithubQueue } from './queue.js'

const REPO = { owner: 'o', name: 'r' }
const OPTIONS = {
  baseBranch: 'dev',
  queueLabel: 'queue',
  failedLabel: 'queue: failed',
  activeLabel: 'queue: active',
  mergeMethod: 'squash' as const,
  requiredChecks: [] as string[],
  ciTimeoutMinutes: 30,
}

type Route = Result<Reply> | ((body: unknown) => Result<Reply>)

function reply(status: number, body: unknown = undefined, etag?: string): Result<Reply> {
  return ok({ status, body, etag })
}

function fake(routes: Record<string, Route>) {
  const calls: string[] = []
  const bodies: unknown[] = []
  const handle = (key: string, body?: unknown): Promise<Result<Reply>> => {
    calls.push(key)
    bodies.push(body)
    const route = routes[key]
    if (route === undefined) return Promise.resolve(failed(`unexpected ${key}`))
    return Promise.resolve(typeof route === 'function' ? route(body) : route)
  }
  const client: Client = {
    get: (path, etag) => handle(`GET ${path}${etag ? ' etag' : ''}`),
    send: (method, path, body) => handle(`${method} ${path}`, body),
  }
  return { client, calls, bodies }
}

const PULLS = '/repos/o/r/pulls?state=open&base=dev&per_page=100'
const listed = (number: number, labels: string[], created = '2026-12-10T10:00:00Z') => ({
  number,
  title: 'a title',
  created_at: created,
  labels: labels.map((name) => ({ name })),
})
const pullBody = (extra: object = {}) => ({
  number: 5,
  draft: false,
  mergeable: true,
  mergeable_state: 'clean',
  head: { sha: 'abc' },
  ...extra,
})
const COMMIT = { commit: { committer: { date: '2026-12-12T11:50:00Z' } } }
const RUNS = { workflow_runs: [{ id: 11, created_at: '2026-12-12T11:51:00Z' }] }
const JOBS = { jobs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] }

function loadRoutes(pull: object = pullBody(), jobs: unknown = JOBS): Record<string, Route> {
  return {
    'GET /repos/o/r/pulls/5': reply(200, pull),
    'GET /repos/o/r/commits/abc': reply(200, COMMIT),
    'GET /repos/o/r/actions/runs?head_sha=abc&per_page=100': reply(200, RUNS),
    'GET /repos/o/r/actions/runs/11/jobs?filter=latest&per_page=100': reply(200, jobs),
  }
}

describe('listOpen', () => {
  it('lists the open pull requests to the base branch, with their labels', async () => {
    const { client } = fake({ [`GET ${PULLS}`]: reply(200, [listed(5, ['queue', 'bug'])], 'e1') })
    const result = await createGithubQueue(client, OPTIONS).listOpen(REPO)
    expect(result).toEqual({
      ok: true,
      value: [
        {
          number: 5,
          title: 'a title',
          labels: ['queue', 'bug'],
          createdAt: Date.parse('2026-12-10T10:00:00Z'),
        },
      ],
    })
  })

  it('asks only for the pull requests to the branch it was told', async () => {
    const path = '/repos/o/r/pulls?state=open&base=release&per_page=100'
    const { client, calls } = fake({ [`GET ${path}`]: reply(200, []) })
    await createGithubQueue(client, { ...OPTIONS, baseBranch: 'release' }).listOpen(REPO)
    expect(calls).toEqual([`GET ${path}`])
  })

  it('writes a branch with a bar in a way the address can carry', async () => {
    const path = '/repos/o/r/pulls?state=open&base=feat%2Fx&per_page=100'
    const { client, calls } = fake({ [`GET ${path}`]: reply(200, []) })
    await createGithubQueue(client, { ...OPTIONS, baseBranch: 'feat/x' }).listOpen(REPO)
    expect(calls).toEqual([`GET ${path}`])
  })

  it('reuses the last list when GitHub says nothing changed', async () => {
    let step = 0
    const { client, calls } = fake({
      [`GET ${PULLS}`]: () =>
        step++ === 0 ? reply(200, [listed(5, ['queue'])], 'e1') : reply(304),
      [`GET ${PULLS} etag`]: () => reply(304),
    })
    const queue = createGithubQueue(client, OPTIONS)
    const first = await queue.listOpen(REPO)
    const second = await queue.listOpen(REPO)
    expect(second).toEqual(first)
    expect(calls).toEqual([`GET ${PULLS}`, `GET ${PULLS} etag`])
  })

  it('passes on an error', async () => {
    const { client } = fake({ [`GET ${PULLS}`]: failed('github 502: boom') })
    expect(await createGithubQueue(client, OPTIONS).listOpen(REPO)).toEqual({
      ok: false,
      error: 'github 502: boom',
    })
  })

  it('fails when the answer is not a list', async () => {
    const { client } = fake({ [`GET ${PULLS}`]: reply(200, { nope: true }) })
    const result = await createGithubQueue(client, OPTIONS).listOpen(REPO)
    expect(result.ok).toBe(false)
  })
})

describe('load', () => {
  it('joins the pull request, its commit and its checks', async () => {
    const { client } = fake(loadRoutes())
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result).toEqual({
      ok: true,
      value: {
        number: 5,
        labels: [],
        createdAt: 0,
        headSha: 'abc',
        headUpdatedAt: Date.parse('2026-12-12T11:50:00Z'),
        draft: false,
        conflicts: false,
        behind: false,
        checks: 'passed',
      },
    })
  })

  it('counts the time from the last thing that happened to the pull request, if it is later than the commit', async () => {
    const { client } = fake(loadRoutes(pullBody({ updated_at: '2026-12-12T12:30:00Z' })))
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result.ok && result.value?.headUpdatedAt).toBe(Date.parse('2026-12-12T12:30:00Z'))
  })

  it('counts the time from the commit if it is later than the last thing that happened', async () => {
    const { client } = fake(loadRoutes(pullBody({ updated_at: '2026-12-12T09:00:00Z' })))
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result.ok && result.value?.headUpdatedAt).toBe(Date.parse('2026-12-12T11:50:00Z'))
  })

  it('knows a pull request is behind', async () => {
    const { client } = fake(loadRoutes(pullBody({ mergeable_state: 'behind' })))
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result.ok && result.value?.behind).toBe(true)
  })

  it('knows a pull request has conflicts', async () => {
    const { client } = fake(loadRoutes(pullBody({ mergeable: false, mergeable_state: 'dirty' })))
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result.ok && result.value?.conflicts).toBe(true)
  })

  it('is not ready while GitHub works out if it can be merged', async () => {
    const { client } = fake(loadRoutes(pullBody({ mergeable: null, mergeable_state: 'unknown' })))
    expect(await createGithubQueue(client, OPTIONS).load(REPO, 5)).toEqual({
      ok: true,
      value: undefined,
    })
  })

  it('reads the labels of the pull request', async () => {
    const { client } = fake(
      loadRoutes(pullBody({ labels: [{ name: 'queue' }], created_at: '2026-12-09T00:00:00Z' }))
    )
    const result = await createGithubQueue(client, OPTIONS).load(REPO, 5)
    expect(result.ok && result.value).toMatchObject({
      labels: ['queue'],
      createdAt: Date.parse('2026-12-09T00:00:00Z'),
    })
  })

  it('uses the required checks it was given', async () => {
    const { client } = fake(loadRoutes())
    const result = await createGithubQueue(client, { ...OPTIONS, requiredChecks: ['image'] }).load(
      REPO,
      5
    )
    expect(result.ok && result.value?.checks).toBe('missing')
  })

  it('passes on an error of any of the three calls', async () => {
    const routes = loadRoutes()
    routes['GET /repos/o/r/commits/abc'] = failed('github 500: x')
    const result = await createGithubQueue(fake(routes).client, OPTIONS).load(REPO, 5)
    expect(result).toEqual({ ok: false, error: 'github 500: x' })
  })
})

describe('update', () => {
  it('asks to update the branch with the head it saw', async () => {
    const { client, calls, bodies } = fake({ 'PUT /repos/o/r/pulls/5/update-branch': reply(202) })
    const result = await createGithubQueue(client, OPTIONS).update(REPO, 5, 'abc')
    expect(result).toEqual({ ok: true, value: undefined })
    expect(calls).toEqual(['PUT /repos/o/r/pulls/5/update-branch'])
    expect(bodies[0]).toEqual({ expected_head_sha: 'abc' })
  })

  it('is fine when the head moved meanwhile, the next pass looks again', async () => {
    const { client } = fake({
      'PUT /repos/o/r/pulls/5/update-branch': reply(422, { message: 'sha' }),
    })
    expect(await createGithubQueue(client, OPTIONS).update(REPO, 5, 'abc')).toEqual({
      ok: true,
      value: undefined,
    })
  })

  it('fails on another status', async () => {
    const { client } = fake({
      'PUT /repos/o/r/pulls/5/update-branch': reply(404, { message: 'Not Found' }),
    })
    const result = await createGithubQueue(client, OPTIONS).update(REPO, 5, 'abc')
    expect(result).toEqual({ ok: false, error: 'update of 5 refused with 404' })
  })
})

describe('merge', () => {
  it('merges with the sha and the method', async () => {
    const { client, bodies } = fake({
      'PUT /repos/o/r/pulls/5/merge': reply(200, { merged: true }),
    })
    const result = await createGithubQueue(client, OPTIONS).merge(REPO, 5, 'abc')
    expect(result).toEqual({ ok: true, value: 'merged' })
    expect(bodies[0]).toEqual({ sha: 'abc', merge_method: 'squash' })
  })

  it('says the head changed when GitHub answers 409', async () => {
    const { client } = fake({
      'PUT /repos/o/r/pulls/5/merge': reply(409, { message: 'Head branch was modified' }),
    })
    expect(await createGithubQueue(client, OPTIONS).merge(REPO, 5, 'abc')).toEqual({
      ok: true,
      value: 'changed',
    })
  })

  it('fails when GitHub refuses it', async () => {
    const { client } = fake({
      'PUT /repos/o/r/pulls/5/merge': reply(405, { message: 'not mergeable' }),
    })
    const result = await createGithubQueue(client, OPTIONS).merge(REPO, 5, 'abc')
    expect(result).toEqual({ ok: false, error: 'merge of 5 refused with 405: not mergeable' })
  })
})

describe('activate and deactivate', () => {
  it('adds the active label', async () => {
    const { client, bodies } = fake({ 'POST /repos/o/r/issues/5/labels': reply(200) })
    expect(await createGithubQueue(client, OPTIONS).activate(REPO, 5)).toEqual({
      ok: true,
      value: undefined,
    })
    expect(bodies[0]).toEqual({ labels: ['queue: active'] })
  })

  it('removes the active label', async () => {
    const path = 'DELETE /repos/o/r/issues/5/labels/queue%3A%20active'
    const { client, calls } = fake({ [path]: reply(200) })
    expect(await createGithubQueue(client, OPTIONS).deactivate(REPO, 5)).toEqual({
      ok: true,
      value: undefined,
    })
    expect(calls).toEqual([path])
  })

  it('is fine when the label was already gone', async () => {
    const path = 'DELETE /repos/o/r/issues/5/labels/queue%3A%20active'
    const { client } = fake({ [path]: reply(404, { message: 'Label does not exist' }) })
    expect(await createGithubQueue(client, OPTIONS).deactivate(REPO, 5)).toEqual({
      ok: true,
      value: undefined,
    })
  })

  it('fails on another status', async () => {
    const path = 'DELETE /repos/o/r/issues/5/labels/queue%3A%20active'
    const { client } = fake({ [path]: reply(403, { message: 'no' }) })
    const result = await createGithubQueue(client, OPTIONS).deactivate(REPO, 5)
    expect(result).toEqual({ ok: false, error: 'removing the label of 5 refused with 403' })
  })
})

describe('fail', () => {
  it('adds the label and writes the reason', async () => {
    const { client, calls, bodies } = fake({
      'POST /repos/o/r/issues/5/labels': reply(200),
      'DELETE /repos/o/r/issues/5/labels/queue%3A%20active': reply(200),
      'POST /repos/o/r/issues/5/comments': reply(201),
    })
    const result = await createGithubQueue(client, OPTIONS).fail(REPO, 5, 'checks_failed')
    expect(result).toEqual({ ok: true, value: undefined })
    expect(calls).toEqual([
      'POST /repos/o/r/issues/5/labels',
      'DELETE /repos/o/r/issues/5/labels/queue%3A%20active',
      'POST /repos/o/r/issues/5/comments',
    ])
    expect(bodies[0]).toEqual({ labels: ['queue: failed'] })
    expect(JSON.stringify(bodies[2])).toContain('checks failed')
  })

  it('does not write the comment when the label failed', async () => {
    const { client, calls } = fake({ 'POST /repos/o/r/issues/5/labels': failed('github 500: x') })
    const result = await createGithubQueue(client, OPTIONS).fail(REPO, 5, 'draft')
    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
})
