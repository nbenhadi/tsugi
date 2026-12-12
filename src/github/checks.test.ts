import { describe, expect, it } from 'vitest'
import { checksState, type CheckRun } from './checks.js'

const done = (name: string, conclusion: string): CheckRun => ({
  name,
  status: 'completed',
  conclusion,
})
const running = (name: string): CheckRun => ({ name, status: 'in_progress', conclusion: null })

describe('checksState with no required names', () => {
  it('is missing when there are no runs', () => {
    expect(checksState([], [])).toBe('missing')
  })

  it('passes when all succeeded, were skipped or neutral', () => {
    const runs = [done('a', 'success'), done('b', 'skipped'), done('c', 'neutral')]
    expect(checksState(runs, [])).toBe('passed')
  })

  it.each(['failure', 'cancelled', 'timed_out', 'action_required', 'stale'])('fails on %s', (c) => {
    expect(checksState([done('a', 'success'), done('b', c)], [])).toBe('failed')
  })

  it('is pending while one is running', () => {
    expect(checksState([done('a', 'success'), running('b')], [])).toBe('pending')
  })

  it('prefers failed over pending', () => {
    expect(checksState([done('a', 'failure'), running('b')], [])).toBe('failed')
  })
})

describe('a required check that was skipped', () => {
  it('is not a pass, it may run later', () => {
    expect(checksState([done('ci', 'skipped')], ['ci'])).toBe('pending')
  })

  it('passes once it runs for real', () => {
    expect(checksState([done('ci', 'success')], ['ci'])).toBe('passed')
  })

  it('does not matter for the checks that are not required', () => {
    expect(checksState([done('ci', 'success'), done('docs', 'skipped')], ['ci'])).toBe('passed')
  })
})

describe('a skipped run after a real result', () => {
  it('does not take away a pass', () => {
    expect(checksState([done('ci', 'success'), done('ci', 'skipped')], ['ci'])).toBe('passed')
  })

  it('does not take away a pass when nothing is required either', () => {
    expect(checksState([done('ci', 'success'), done('ci', 'skipped')], [])).toBe('passed')
  })

  it('does not hide a failure', () => {
    expect(checksState([done('ci', 'failure'), done('ci', 'skipped')], ['ci'])).toBe('failed')
  })

  it('does not matter in which order they came', () => {
    expect(checksState([done('ci', 'skipped'), done('ci', 'success')], ['ci'])).toBe('passed')
  })

  it('is still waiting when it is all skipped', () => {
    expect(checksState([done('ci', 'skipped'), done('ci', 'skipped')], ['ci'])).toBe('pending')
  })

  it('is replaced by a newer run that is going', () => {
    expect(checksState([done('ci', 'success'), running('ci')], ['ci'])).toBe('pending')
  })

  it('is replaced by a newer real result', () => {
    expect(checksState([done('ci', 'failure'), done('ci', 'success')], ['ci'])).toBe('passed')
  })
})

describe('checksState with required names', () => {
  it('only looks at the required ones', () => {
    const runs = [done('ci', 'success'), done('other', 'failure')]
    expect(checksState(runs, ['ci'])).toBe('passed')
  })

  it('is missing when none of them has started', () => {
    expect(checksState([done('other', 'success')], ['ci'])).toBe('missing')
  })

  it('is pending when only some of them have started', () => {
    expect(checksState([done('ci', 'success')], ['ci', 'image'])).toBe('pending')
  })

  it('passes when all of them passed', () => {
    const runs = [done('ci', 'success'), done('image', 'success')]
    expect(checksState(runs, ['ci', 'image'])).toBe('passed')
  })

  it('uses the latest run when a name appears twice', () => {
    const runs = [done('ci', 'failure'), done('ci', 'success')]
    expect(checksState(runs, ['ci'])).toBe('passed')
  })
})
