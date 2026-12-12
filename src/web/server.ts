import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Status, StatusEvent } from '../status/store.js'
import logo from './ui/logo.svg'
import { PAGE } from './page.js'

const HEARTBEAT_MS = 25_000

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy':
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'",
}

interface WebOptions {
  status: Status
  password: string | undefined
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

function passwordOf(header: string | undefined): string {
  if (!header?.startsWith('Basic ')) return ''
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8')
  return decoded.slice(decoded.indexOf(':') + 1)
}

function isAllowed(request: IncomingMessage, password: string | undefined): boolean {
  if (password === undefined) return true
  const given = passwordOf(request.headers.authorization)
  return given !== '' && timingSafeEqual(digest(given), digest(password))
}

function send(response: ServerResponse, status: number, type: string, body: string): void {
  response.writeHead(status, { 'content-type': type, ...SECURITY_HEADERS })
  response.end(body)
}

function sendJson(response: ServerResponse, body: unknown): void {
  send(response, 200, 'application/json; charset=utf-8', JSON.stringify(body))
}

function stream(response: ServerResponse, status: Status): void {
  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    connection: 'keep-alive',
    ...SECURITY_HEADERS,
  })
  const write = (event: StatusEvent | { type: 'init'; snapshot: unknown; logs: unknown }) =>
    response.write(`data: ${JSON.stringify(event)}\n\n`)
  write({ type: 'init', snapshot: status.snapshot(), logs: status.logs() })
  const stop = status.subscribe(write)
  const beat = setInterval(() => response.write(': keep-alive\n\n'), HEARTBEAT_MS)
  response.on('close', () => {
    clearInterval(beat)
    stop()
  })
}

export function createWebServer(options: WebOptions): Server {
  return createServer((request, response) => {
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET')
      return send(response, 405, 'text/plain; charset=utf-8', 'method not allowed')
    }
    const path = (request.url ?? '/').split('?')[0]
    if (path === '/health') return send(response, 200, 'text/plain; charset=utf-8', 'ok')
    if (path === '/favicon.svg') return send(response, 200, 'image/svg+xml', logo)
    if (!isAllowed(request, options.password)) {
      response.setHeader('www-authenticate', 'Basic realm="tsugi", charset="UTF-8"')
      return send(response, 401, 'text/plain; charset=utf-8', 'password needed')
    }
    if (path === '/') return send(response, 200, 'text/html; charset=utf-8', PAGE)
    if (path === '/api/status') {
      return sendJson(response, { ...options.status.snapshot(), logs: options.status.logs() })
    }
    if (path === '/api/events') return stream(response, options.status)
    return send(response, 404, 'text/plain; charset=utf-8', 'not found')
  })
}
