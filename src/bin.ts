#!/usr/bin/env node
import { existsSync } from 'node:fs'
import { main } from './cli.js'

if (existsSync('.env')) process.loadEnvFile('.env')

process.exitCode = main(process.argv.slice(2), process.env, {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
})
