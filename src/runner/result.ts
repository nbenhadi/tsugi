export type Result<T> = { ok: true; value: T } | { ok: false; error: string; waitSeconds?: number }

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

export function failed(error: string, waitSeconds?: number): Result<never> {
  return waitSeconds === undefined ? { ok: false, error } : { ok: false, error, waitSeconds }
}
