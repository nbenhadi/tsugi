import { describe, expect, it } from 'vitest'
import { failMessage } from './messages.js'
import type { FailReason } from './core/types.js'

const SETTINGS = { failedLabel: 'queue: failed', ciTimeoutMinutes: 30 }

describe('failMessage', () => {
  it.each<FailReason>(['draft', 'conflicts', 'checks_failed', 'timeout'])(
    'says how to try again, for %s',
    (reason) => {
      expect(failMessage(reason, SETTINGS)).toContain('`queue: failed`')
    }
  )

  it('says what happened first', () => {
    expect(failMessage('draft', SETTINGS)).toMatch(/^Removed from the queue: .*draft/)
    expect(failMessage('conflicts', SETTINGS)).toMatch(/^Removed from the queue: .*conflicts/)
    expect(failMessage('checks_failed', SETTINGS)).toMatch(
      /^Removed from the queue: .*checks failed/
    )
  })

  it('names the time of the timeout', () => {
    expect(failMessage('timeout', { ...SETTINGS, ciTimeoutMinutes: 45 })).toContain('45 minutes')
  })

  it('uses the label that was given', () => {
    expect(failMessage('draft', { ...SETTINGS, failedLabel: 'broken' })).toContain('`broken`')
  })
})
