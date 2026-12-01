/**
 * "Track by hand" progress for the map: the ids the player ticked, kept in localStorage (versioned
 * key) and exportable as a small JSON file. Pure functions with the storage passed in, so they can
 * be tested without a browser.
 */

export const MANUAL_KEY = 'botw-map-progress-v1'
const FORMAT = 'botw-map-progress'
const VERSION = 1

export interface KVStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface Stored {
  version: typeof VERSION
  updatedAt: number
  done: string[]
}

export interface ExportFile {
  format: typeof FORMAT
  version: typeof VERSION
  exportedAt: string
  count: number
  done: string[]
}

/** Ticked ids from storage. Unknown ids (from another data version) are dropped when `known` is given. */
export function loadManual(store: KVStore, known?: ReadonlySet<string>): Set<string> {
  try {
    const raw = store.getItem(MANUAL_KEY)
    if (!raw) return new Set()
    const data = JSON.parse(raw) as Partial<Stored>
    if (data.version !== VERSION || !Array.isArray(data.done)) return new Set()
    return new Set(data.done.filter((id): id is string => typeof id === 'string' && (!known || known.has(id))))
  } catch {
    return new Set()
  }
}

/** Returns false when the browser refused to store it (private mode, full storage). */
export function saveManual(store: KVStore, done: ReadonlySet<string>, now = Date.now()): boolean {
  const data: Stored = { version: VERSION, updatedAt: now, done: [...done].sort() }
  try {
    store.setItem(MANUAL_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function clearManual(store: KVStore): void {
  try {
    store.removeItem(MANUAL_KEY)
  } catch {
    /* nothing stored */
  }
}

export function toggleManual(done: ReadonlySet<string>, id: string, on = !done.has(id)): Set<string> {
  const next = new Set(done)
  if (on) next.add(id)
  else next.delete(id)
  return next
}

export function exportManual(done: ReadonlySet<string>, now = new Date()): string {
  const file: ExportFile = { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), count: done.size, done: [...done].sort() }
  return JSON.stringify(file, null, 2)
}

export class ImportError extends Error {}

/**
 * Reads an exported progress file. Ids this version doesn't know are skipped and counted, so a file
 * from an older or newer data set still imports what it can.
 */
export function parseManualImport(text: string, known: ReadonlySet<string>): { done: Set<string>; unknown: number } {
  let data: Partial<ExportFile>
  try {
    data = JSON.parse(text)
  } catch {
    throw new ImportError('This file is not a progress export (it is not JSON).')
  }
  if (!data || typeof data !== 'object' || data.format !== FORMAT) throw new ImportError('This file is not a progress export from this map.')
  if (data.version !== VERSION) throw new ImportError(`This progress file has version ${String(data.version)}; this page reads version ${VERSION}.`)
  if (!Array.isArray(data.done)) throw new ImportError('This progress file has no list of finished items.')
  const done = new Set<string>()
  let unknown = 0
  for (const id of data.done) {
    if (typeof id === 'string' && known.has(id)) done.add(id)
    else unknown++
  }
  return { done, unknown }
}
