import { describe, expect, it } from 'vitest'
import { describeVersion, VERSION } from './version.js'

describe('describeVersion', () => {
  it('writes the version and the short revision', () => {
    expect(describeVersion('0.1.1', '634f527')).toBe('0.1.1 (634f527)')
  })

  it('writes only the version when there is no revision', () => {
    expect(describeVersion('0.1.1', '')).toBe('0.1.1')
  })

  it('has the version of the package', () => {
    expect(VERSION).toBe('0.0.0-test')
  })
})
