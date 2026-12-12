import { describe, expect, it } from 'vitest'
import { failed, ok, type Result } from '../runner/result.js'
import { loadChecks } from './actions.js'
import type { Client, Reply } from './client.js'

const BASE = '/repos/o/r'
const RUNS = `${BASE}/actions/runs?head_sha=abc&per_page=100`
const jobsOf = (id: number) => `${BASE}/actions/runs/${id}/jobs?filter=latest&per_page=100`

function reply(body: unknown): Result<Reply> {
  return ok({ status: 200, body, etag: undefined })
}

function fake(routes: Record<string, Result<Reply>>) {
  const calls: string[] = []
  const client: Client = {
    get: async (path) => {
      calls.push(path)
      return routes[path] ?? failed(`unexpected ${path}`)
    },
    send: async () => failed('not used'),
  }
  return { client, calls }
}

const run = (id: number, created: string) => ({ id, created_at: created })
const job = (name: string, status: string, conclusion: string | null) => ({
  name,
  status,
  conclusion,
})

describe('loadChecks', () => {
  it('turns the jobs of the workflow runs into checks', async () => {
    const { client } = fake({
      [RUNS]: reply({ workflow_runs: [run(11, '2026-12-12T10:00:00Z')] }),
      [jobsOf(11)]: reply({
        jobs: [job('ci', 'completed', 'success'), job('image', 'in_progress', null)],
      }),
    })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({
      ok: true,
      value: [
        { name: 'ci', status: 'completed', conclusion: 'success' },
        { name: 'image', status: 'in_progress', conclusion: null },
      ],
    })
  })

  it('puts the newest run last, so the latest result of a job wins', async () => {
    const { client } = fake({
      [RUNS]: reply({
        workflow_runs: [run(12, '2026-12-12T10:05:00Z'), run(11, '2026-12-12T10:00:00Z')],
      }),
      [jobsOf(11)]: reply({ jobs: [job('ci', 'completed', 'skipped')] }),
      [jobsOf(12)]: reply({ jobs: [job('ci', 'completed', 'success')] }),
    })
    const result = await loadChecks(client, BASE, 'abc')
    expect(result.ok && result.value.map((check) => check.conclusion)).toEqual([
      'skipped',
      'success',
    ])
  })

  it('orders by the date and not by how GitHub listed them', async () => {
    const { client } = fake({
      [RUNS]: reply({
        workflow_runs: [run(11, '2026-12-12T10:00:00Z'), run(12, '2026-12-12T10:05:00Z')],
      }),
      [jobsOf(11)]: reply({ jobs: [job('ci', 'completed', 'failure')] }),
      [jobsOf(12)]: reply({ jobs: [job('ci', 'completed', 'success')] }),
    })
    const result = await loadChecks(client, BASE, 'abc')
    expect(result.ok && result.value.map((check) => check.conclusion)).toEqual([
      'failure',
      'success',
    ])
  })

  it('is empty when there are no workflow runs, and asks for no jobs', async () => {
    const { client, calls } = fake({ [RUNS]: reply({ workflow_runs: [] }) })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({ ok: true, value: [] })
    expect(calls).toEqual([RUNS])
  })

  it('is empty when the answer has no list', async () => {
    const { client } = fake({ [RUNS]: reply({}) })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({ ok: true, value: [] })
  })

  it('leaves out jobs that have no name', async () => {
    const { client } = fake({
      [RUNS]: reply({ workflow_runs: [run(11, '2026-12-12T10:00:00Z')] }),
      [jobsOf(11)]: reply({ jobs: [{ status: 'completed', conclusion: 'success' }] }),
    })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({ ok: true, value: [] })
  })

  it('passes on the error of listing the runs', async () => {
    const { client } = fake({ [RUNS]: failed('github 403: no access', 90) })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({
      ok: false,
      error: 'github 403: no access',
      waitSeconds: 90,
    })
  })

  it('passes on the error of reading the jobs of a run', async () => {
    const { client } = fake({
      [RUNS]: reply({ workflow_runs: [run(11, '2026-12-12T10:00:00Z')] }),
      [jobsOf(11)]: failed('github 500: x'),
    })
    expect(await loadChecks(client, BASE, 'abc')).toEqual({ ok: false, error: 'github 500: x' })
  })
})
