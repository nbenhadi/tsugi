import type { Result } from '../runner/result.js'
import { ok } from '../runner/result.js'
import type { CheckRun } from './checks.js'
import type { Client } from './client.js'
import { jsonOf, listOf, textOf, timeOf } from './shape.js'

interface WorkflowRun {
  id: number
  createdAt: number
}

function toRun(raw: unknown): WorkflowRun {
  const run = jsonOf(raw)
  return { id: Number(run.id), createdAt: timeOf(run.created_at) }
}

function toCheck(raw: unknown): CheckRun[] {
  const job = jsonOf(raw)
  const name = textOf(job.name)
  if (name === '') return []
  const conclusion = typeof job.conclusion === 'string' ? job.conclusion : null
  return [{ name, status: textOf(job.status), conclusion }]
}

export async function loadChecks(
  client: Client,
  base: string,
  sha: string
): Promise<Result<CheckRun[]>> {
  const listed = await client.get(`${base}/actions/runs?head_sha=${sha}&per_page=100`)
  if (!listed.ok) return listed
  const runs = listOf(jsonOf(listed.value.body).workflow_runs)
    .map(toRun)
    .sort((a, b) => a.createdAt - b.createdAt || a.id - b.id)
  const checks: CheckRun[] = []
  for (const run of runs) {
    const jobs = await client.get(`${base}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`)
    if (!jobs.ok) return jobs
    checks.push(...listOf(jsonOf(jobs.value.body).jobs).flatMap(toCheck))
  }
  return ok(checks)
}
