import { describe, expect, it } from 'vitest'
import { createClient, type FetchLike } from './client.js'

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body: string | undefined
}

function fakeFetch(replies: Response[]) {
  const calls: Call[] = []
  const send: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init.method,
      headers: init.headers,
      body: init.body,
    })
    const reply = replies.shift()
    if (!reply) throw new Error('no reply left')
    return reply
  }
  return { send, calls }
}

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

function client(replies: Response[]) {
  const { send, calls } = fakeFetch(replies)
  return { calls, api: createClient({ token: 'tok', apiUrl: 'https://api.test', fetch: send }) }
}

describe('request', () => {
  it('sends the token and the version headers', async () => {
    const { api, calls } = client([json({ a: 1 })])
    const result = await api.get('/repos/o/r')
    expect(result).toEqual({ ok: true, value: { status: 200, body: { a: 1 }, etag: undefined } })
    expect(calls[0]?.url).toBe('https://api.test/repos/o/r')
    expect(calls[0]?.headers).toMatchObject({
      authorization: 'Bearer tok',
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
    })
  })

  it('sends a body as json', async () => {
    const { api, calls } = client([json({})])
    await api.send('PUT', '/x', { sha: 'abc' })
    expect(calls[0]).toMatchObject({ method: 'PUT', body: '{"sha":"abc"}' })
    expect(calls[0]?.headers['content-type']).toBe('application/json')
  })

  it('sends the etag it was given and reports a 304', async () => {
    const { api, calls } = client([new Response(null, { status: 304 })])
    const result = await api.get('/x', 'W/"1"')
    expect(calls[0]?.headers['if-none-match']).toBe('W/"1"')
    expect(result).toMatchObject({ ok: true, value: { status: 304 } })
  })

  it('returns the etag of the answer', async () => {
    const { api } = client([json([], { headers: { etag: 'W/"2"' } })])
    expect(await api.get('/x')).toMatchObject({ ok: true, value: { etag: 'W/"2"' } })
  })

  it('returns the status of an answer that is not an error for us', async () => {
    const { api } = client([json({ message: 'sha' }, { status: 409 })])
    expect(await api.send('PUT', '/x', {})).toMatchObject({ ok: true, value: { status: 409 } })
  })
})

describe('errors', () => {
  it('says when the network fails', async () => {
    const api = createClient({
      token: 't',
      apiUrl: 'https://api.test',
      fetch: async () => {
        throw new Error('offline')
      },
    })
    expect(await api.get('/x')).toEqual({ ok: false, error: 'network error: offline' })
  })

  it('says when the token is not valid', async () => {
    const { api } = client([json({ message: 'Bad credentials' }, { status: 401 })])
    expect(await api.get('/x')).toEqual({ ok: false, error: 'github 401: Bad credentials' })
  })

  it('waits as long as retry-after says', async () => {
    const { api } = client([
      json({ message: 'slow down' }, { status: 429, headers: { 'retry-after': '42' } }),
    ])
    expect(await api.get('/x')).toMatchObject({ ok: false, waitSeconds: 42 })
  })

  it('waits until the limit resets when there is no calls left', async () => {
    const reset = Math.floor(Date.now() / 1000) + 100
    const { api } = client([
      json(
        { message: 'rate limit' },
        { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': `${reset}` } }
      ),
    ])
    const result = await api.get('/x')
    expect(result).toMatchObject({ ok: false })
    expect(result.ok ? 0 : (result.waitSeconds ?? 0)).toBeGreaterThan(90)
  })

  it('reports a server error', async () => {
    const { api } = client([new Response('boom', { status: 502 })])
    expect(await api.get('/x')).toEqual({ ok: false, error: 'github 502: boom' })
  })

  it('reports an answer that is not json', async () => {
    const { api } = client([new Response('<html>', { status: 200 })])
    expect(await api.get('/x')).toEqual({
      ok: false,
      error: 'github answered with something that is not json',
    })
  })
})
