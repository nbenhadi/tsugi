import { failed, ok, type Result } from '../runner/result.js'
import type { Status } from '../status/store.js'
import { createWebServer } from './server.js'

interface ListenOptions {
  status: Status
  password: string | undefined
  port: number
  signal: AbortSignal
}

export function listenWeb(options: ListenOptions): Promise<Result<number>> {
  const server = createWebServer(options)
  return new Promise((resolve) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      resolve(
        failed(`the web page could not open port ${options.port}: ${error.code ?? error.message}`)
      )
    })
    server.listen(options.port, '0.0.0.0', () => {
      options.signal.addEventListener('abort', () => {
        server.closeAllConnections()
        server.close()
      })
      const address = server.address()
      resolve(ok(typeof address === 'object' && address ? address.port : options.port))
    })
  })
}
