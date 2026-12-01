import { ImportError, MANUAL_KEY, clearManual, exportManual, loadManual, parseManualImport, saveManual, toggleManual, type KVStore } from './manualProgress'
import { allMapTargets, targetsFromManual, trackableIds } from './targets'

function memoryStore(): KVStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
}

const known = new Set(['a', 'b', 'c'])

describe('manual map progress', () => {
  it('saves and loads ticked ids under a versioned key', () => {
    const store = memoryStore()
    expect(loadManual(store)).toEqual(new Set())
    expect(saveManual(store, new Set(['b', 'a']), 1000)).toBe(true)
    expect(JSON.parse(store.data.get(MANUAL_KEY)!)).toEqual({ version: 1, updatedAt: 1000, done: ['a', 'b'] })
    expect(loadManual(store)).toEqual(new Set(['a', 'b']))
  })

  it('drops unknown ids and ignores broken or foreign data', () => {
    const store = memoryStore()
    saveManual(store, new Set(['a', 'zzz']))
    expect(loadManual(store, known)).toEqual(new Set(['a']))
    store.data.set(MANUAL_KEY, '{oops')
    expect(loadManual(store)).toEqual(new Set())
    store.data.set(MANUAL_KEY, JSON.stringify({ version: 2, done: ['a'] }))
    expect(loadManual(store)).toEqual(new Set())
  })

  it('reports a storage that refuses writes', () => {
    const store = { ...memoryStore(), setItem: () => { throw new Error('QuotaExceeded') } }
    expect(saveManual(store, new Set(['a']))).toBe(false)
  })

  it('toggles without mutating the old set', () => {
    const a = new Set(['a'])
    const b = toggleManual(a, 'b')
    expect([...b].sort()).toEqual(['a', 'b'])
    expect(a.has('b')).toBe(false)
    expect(toggleManual(b, 'a').has('a')).toBe(false)
    expect(toggleManual(b, 'a', true).has('a')).toBe(true)
  })

  it('resets', () => {
    const store = memoryStore()
    saveManual(store, new Set(['a']))
    clearManual(store)
    expect(store.data.has(MANUAL_KEY)).toBe(false)
  })

  it('exports and imports the same ids', () => {
    const text = exportManual(new Set(['c', 'a']), new Date('2026-12-01T10:00:00Z'))
    const file = JSON.parse(text)
    expect(file).toMatchObject({ format: 'botw-map-progress', version: 1, exportedAt: '2026-12-01T10:00:00.000Z', count: 2, done: ['a', 'c'] })
    expect(parseManualImport(text, known)).toEqual({ done: new Set(['a', 'c']), unknown: 0 })
  })

  it('counts unknown ids on import and rejects other files', () => {
    const text = JSON.stringify({ format: 'botw-map-progress', version: 1, done: ['a', 'nope', 5] })
    expect(parseManualImport(text, known)).toEqual({ done: new Set(['a']), unknown: 2 })
    expect(() => parseManualImport('not json', known)).toThrow(ImportError)
    expect(() => parseManualImport('{"done":[]}', known)).toThrow(/not a progress export/)
    expect(() => parseManualImport('{"format":"botw-map-progress","version":9,"done":[]}', known)).toThrow(/version 9/)
  })

  it('applies ticks to the real catalogue, never to untracked Lynels', () => {
    const ids = trackableIds()
    const korok = allMapTargets().find((t) => t.category === 'koroks')!
    const lynel = allMapTargets().find((t) => t.untracked)!
    expect(ids.has(korok.id)).toBe(true)
    expect(ids.has(lynel.id)).toBe(false)
    const ts = targetsFromManual(new Set([korok.id, lynel.id]))
    expect(ts.find((t) => t.id === korok.id)!.done).toBe(true)
    expect(ts.find((t) => t.id === lynel.id)!.done).toBe(false)
  })
})
