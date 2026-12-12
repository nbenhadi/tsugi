declare const __VERSION__: string
declare const __REVISION__: string

export const VERSION = __VERSION__
export const REVISION = __REVISION__

export function describeVersion(version: string, revision: string): string {
  return revision === '' ? version : `${version} (${revision})`
}
