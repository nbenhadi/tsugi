import { describe, expect, it } from 'vitest'
import { createLogger } from './logger.js'

function make(level: 'debug' | 'info' | 'warn' | 'error') {
  const lines: string[] = []
  const logger = createLogger(
    level,
    (line) => lines.push(line),
    () => new Date('2026-12-12T10:00:00.000Z')
  )
  return { logger, lines }
}

describe('createLogger', () => {
  it('writes the time, the level and the message', () => {
    const { logger, lines } = make('info')
    logger.info('merged')
    expect(lines).toEqual(['2026-12-12T10:00:00.000Z info merged'])
  })

  it('adds the fields after the message', () => {
    const { logger, lines } = make('info')
    logger.info('merged', { repo: 'a/b', number: 4 })
    expect(lines[0]).toBe('2026-12-12T10:00:00.000Z info merged repo=a/b number=4')
  })

  it('leaves out what is below the level', () => {
    const { logger, lines } = make('warn')
    logger.debug('a')
    logger.info('b')
    logger.warn('c')
    logger.error('d')
    expect(lines.map((line) => line.split(' ')[1])).toEqual(['warn', 'error'])
  })

  it('writes everything at the debug level', () => {
    const { logger, lines } = make('debug')
    logger.debug('a')
    expect(lines).toHaveLength(1)
  })
})
