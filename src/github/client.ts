import { failed, ok, type Result } from '../runner/result.js'

export interface FetchInit {
  method: string
  headers: Record<string, string>
  body: string | undefined
}

export type FetchLike = (url: string, init: FetchInit) => Promise<Response>

export interface Reply {
  status: number
  body: unknown
  etag: string | undefined
}

export interface Client {
  get(path: string, etag?: string): Promise<Result<Reply>>
  send(method: string, path: string, body?: unknown): Promise<Result<Reply>>
}

interface ClientOptions {
  token: string
  apiUrl: string
  fetch?: FetchLike
}

function waitOf(response: Response): number | undefined {
  const retry = Number(response.headers.get('retry-after'))
  if (retry > 0) return retry
  if (response.headers.get('x-ratelimit-remaining') !== '0') return undefined
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  return reset > 0 ? Math.max(1, Math.ceil(reset - Date.now() / 1000)) : undefined
}

function messageOf(text: string): string {
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      return String(parsed.message)
    }
  } catch {
    return text.slice(0, 200)
  }
  return text.slice(0, 200)
}

async function readReply(response: Response): Promise<Result<Reply>> {
  const etag = response.headers.get('etag') ?? undefined
  if (response.status === 304) return ok({ status: 304, body: undefined, etag })
  const text = await response.text()
  if (
    response.status === 401 ||
    response.status >= 500 ||
    response.status === 403 ||
    response.status === 429
  ) {
    return failed(`github ${response.status}: ${messageOf(text)}`, waitOf(response))
  }
  if (text === '') return ok({ status: response.status, body: undefined, etag })
  try {
    return ok({ status: response.status, body: JSON.parse(text) as unknown, etag })
  } catch {
    return failed('github answered with something that is not json')
  }
}

export function createClient(options: ClientOptions): Client {
  const send: FetchLike =
    options.fetch ?? ((url, init) => fetch(url, { ...init, body: init.body ?? null }))

  async function request(
    method: string,
    path: string,
    body?: unknown,
    etag?: string
  ): Promise<Result<Reply>> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${options.token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'tsugi',
    }
    if (body !== undefined) headers['content-type'] = 'application/json'
    if (etag !== undefined) headers['if-none-match'] = etag
    try {
      const response = await send(`${options.apiUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      return await readReply(response)
    } catch (error) {
      return failed(`network error: ${error instanceof Error ? error.message : 'unknown'}`)
    }
  }

  return {
    get: (path, etag) => request('GET', path, undefined, etag),
    send: (method, path, body) => request(method, path, body),
  }
}
