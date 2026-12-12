import type { ChecksState } from '../core/types.js'

export interface CheckRun {
  name: string
  status: string
  conclusion: string | null
}

const GOOD = new Set(['success', 'skipped', 'neutral'])

function isFinished(run: CheckRun, required: string[]): boolean {
  if (run.status !== 'completed') return false
  return !(required.includes(run.name) && run.conclusion === 'skipped')
}

function isReal(run: CheckRun): boolean {
  return run.status === 'completed' && run.conclusion !== 'skipped'
}

function latestByName(runs: CheckRun[]): CheckRun[] {
  const latest = new Map<string, CheckRun>()
  for (const run of runs) {
    const known = latest.get(run.name)
    const hidesResult = known !== undefined && isReal(known) && run.conclusion === 'skipped'
    if (!hidesResult) latest.set(run.name, run)
  }
  return [...latest.values()]
}

export function checksState(runs: CheckRun[], required: string[]): ChecksState {
  const named = latestByName(runs)
  const relevant = required.length > 0 ? named.filter((run) => required.includes(run.name)) : named
  if (relevant.length === 0) return 'missing'
  const finished = relevant.filter((run) => isFinished(run, required))
  if (finished.some((run) => !GOOD.has(run.conclusion ?? ''))) return 'failed'
  const absent = required.length > relevant.length
  return finished.length < relevant.length || absent ? 'pending' : 'passed'
}
