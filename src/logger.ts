import type { LogLevel } from './config/env.js'

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 }

type Fields = Record<string, string | number | boolean>

export interface Logger {
  debug(message: string, fields?: Fields): void
  info(message: string, fields?: Fields): void
  warn(message: string, fields?: Fields): void
  error(message: string, fields?: Fields): void
}

export function createLogger(
  level: LogLevel,
  write: (line: string) => void,
  now: () => Date = () => new Date()
): Logger {
  function log(at: LogLevel, message: string, fields: Fields = {}): void {
    if (ORDER[at] < ORDER[level]) return
    const rest = Object.entries(fields).map(([key, value]) => ` ${key}=${value}`)
    write(`${now().toISOString()} ${at} ${message}${rest.join('')}`)
  }
  return {
    debug: (message, fields) => log('debug', message, fields),
    info: (message, fields) => log('info', message, fields),
    warn: (message, fields) => log('warn', message, fields),
    error: (message, fields) => log('error', message, fields),
  }
}
