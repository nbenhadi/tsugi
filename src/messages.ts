import type { FailReason } from './core/types.js'

interface MessageSettings {
  failedLabel: string
  ciTimeoutMinutes: number
}

function cause(reason: FailReason, settings: MessageSettings): string {
  switch (reason) {
    case 'draft':
      return 'it is a draft'
    case 'conflicts':
      return 'it has conflicts with the base branch'
    case 'checks_failed':
      return 'the checks failed'
    case 'timeout':
      return `the checks did not finish in ${settings.ciTimeoutMinutes} minutes`
  }
}

export function failMessage(reason: FailReason, settings: MessageSettings): string {
  return `Removed from the queue: ${cause(reason, settings)}. Fix it and remove the \`${settings.failedLabel}\` label to try again.`
}
