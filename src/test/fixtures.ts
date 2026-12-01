import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Real saves live in the gitignored fixtures-local/ folder; tests that need them skip in CI. */
export const FIXTURE_ROOT = join(process.cwd(), 'fixtures-local', 'nxnative-save')
export const hasFixtures = existsSync(join(FIXTURE_ROOT, '1', 'game_data.sav'))

export function readFixture(rel: string): Uint8Array {
  const buf = readFileSync(join(FIXTURE_ROOT, rel))
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice()
}

export function fixtureMtime(rel: string): number {
  return statSync(join(FIXTURE_ROOT, rel)).mtimeMs
}
