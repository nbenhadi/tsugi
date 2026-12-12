#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { main } from './cli.js'

if (existsSync('.env')) process.loadEnvFile('.env')

const stop = new AbortController()
process.on('SIGTERM', () => stop.abort())
process.on('SIGINT', () => stop.abort())

process.exitCode = await main(
  process.argv.slice(2),
  process.env,
  { out: (line) => console.log(line), err: (line) => console.error(line) },
  { signal: stop.signal }
)
