import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { REGIONS, categoryInfo, hasPosition, linkWorldPosition, markDone, progress, sortByDistance, stampTargets, type CategoryId, type Target } from '../lib/save/completion'
import { findIconNear, readIcons, stampBudget, supportsStamps } from '../lib/save/stamps'
import type { GameData } from '../lib/save/gamedata'
import { formatRelative } from '../lib/save/slot'
import { useSession, type LoadedSlot } from '../state/session'
import { Modal, Notice, Progress } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { MAP_CATEGORIES, findMapTarget, targetsFromManual, targetsFromSave, trackableIds } from '../lib/map/targets'
import { clearManual, exportManual, ImportError, loadManual, parseManualImport, saveManual, toggleManual } from '../lib/map/manualProgress'
import { parseMapHash } from '../lib/map/route'
import { LeafletMap, type MapControl, type MapView, type TileStatus } from '../map/LeafletMap'
import { MAP_GLYPH, STATE_LABEL, markerState } from '../map/markers'
import { isMissing, noun, plural, sortByRegion, fmtPos } from '../editor/tracker/plan'
import '../map/map.css'

type Mode = 'save' | 'manual'
type Status = 'missing' | 'done' | 'all'

const PAGE = 120

interface Source {
  gd: GameData
  slot: LoadedSlot
  /** The slot open in the editor: changes go through edit()/undo and the editor's Save flow. */
  editable: boolean
}

function slotLabel(s: LoadedSlot) {
  const kind = s.caption?.isAuto === false ? 'Manual save' : s.caption?.isAuto ? 'Autosave' : 'Save'
  return `${kind}${s.entry.id ? ` · slot ${s.entry.id}` : ''} · ${formatRelative(s.when)}${s.caption ? ` · ${s.caption.location}` : ''}`
}

function useManualProgress() {
  const known = useMemo(() => trackableIds(), [])
  const [done, setDone] = useState(() => loadManual(localStorage, known))
  const [storeFailed, setStoreFailed] = useState(false)
  const set = useCallback((next: Set<string>) => {
    setDone(next)
    setStoreFailed(!saveManual(localStorage, next))
  }, [])
  const reset = useCallback(() => {
    clearManual(localStorage)
    setDone(new Set())
  }, [])
  return { done, set, reset, known, storeFailed }
}

/** Search order: name starts with the query, then name contains it, then detail / region matches. */
function searchRank(t: Target, q: string) {
  const name = t.name.toLowerCase()
  return name.startsWith(q) ? 0 : name.includes(q) ? 1 : 2
}

/** Stamps targets in the given order (each with its category's icon) until no stamp is free. */
function placeInOrder(gd: GameData, ordered: readonly Target[]): number {
  let placed = 0
  for (const t of ordered) {
    if (stampBudget(gd).free === 0) break
    placed += stampTargets(gd, [t], categoryInfo(t.category).stampIcon!)
  }
  return placed
}

const inView = (t: Target, v: MapView | null) =>
  !v || (t.x !== undefined && t.z !== undefined && t.x >= v.minX && t.x <= v.maxX && t.z >= v.minZ && t.z <= v.maxZ)

export function MapPage({ onOpenEditor, onLoadSave }: { onOpenEditor: () => void; onLoadSave: () => void }) {
  const { slots, session, edit, undo, toast, openSlot } = useSession()
  const manual = useManualProgress()
  const readable = useMemo(() => slots.filter((s) => s.gd), [slots])
  const [mode, setMode] = useState<Mode>(() => (session || readable.length ? 'save' : 'manual'))
  const [slotKey, setSlotKey] = useState<string | null>(null)
  const ids = { search: useId(), region: useId(), status: useId(), slot: useId(), cats: useId(), mode: useId() }

  const source: Source | null = useMemo(() => {
    if (session && (slotKey === null || slotKey === session.slot.key)) return { gd: session.gd, slot: session.slot, editable: true }
    const slot = readable.find((s) => s.key === slotKey) ?? readable[0]
    return slot?.gd ? { gd: slot.gd, slot, editable: false } : null
  }, [session, slotKey, readable])
  const fromSave = mode === 'save' && !!source

  const targets = useMemo(() => (fromSave ? targetsFromSave(source!.gd) : targetsFromManual(manual.done)), [fromSave, source, manual.done])
  const link = useMemo(() => (fromSave ? linkWorldPosition(source!.gd) : null), [fromSave, source])

  const [cats, setCats] = useState<Set<CategoryId>>(() => new Set(MAP_CATEGORIES.map((c) => c.id)))
  const [status, setStatus] = useState<Status>('missing')
  const [region, setRegion] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyInView, setOnlyInView] = useState(true)
  const [view, setView] = useState<MapView | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [drawer, setDrawer] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [tiles, setTiles] = useState<TileStatus>({ loading: true, failed: 0, loaded: 0 })
  const [confirmMark, setConfirmMark] = useState<Target | null>(null)
  const [stampAll, setStampAll] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [pendingImport, setPendingImport] = useState<{ done: Set<string>; from: string; unknown?: number } | null>(null)
  const control = useRef<MapControl | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => setLimit(PAGE), [cats, status, region, query, onlyInView, mode])

  const counts = useMemo(() => {
    const m = new Map<CategoryId, { done: number; total: number; positioned: number }>()
    for (const c of MAP_CATEGORIES) {
      const ts = targets.filter((t) => t.category === c.id)
      m.set(c.id, { ...progress(ts), positioned: ts.filter(hasPosition).length })
    }
    return m
  }, [targets])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return targets.filter((t) => {
      if (!cats.has(t.category)) return false
      if (status === 'missing' && (t.done || t.untracked)) return false
      if (status === 'done' && !t.done) return false
      if (region && t.region !== region) return false
      if (q && !`${t.name} ${t.detail ?? ''} ${t.region ?? ''} ${categoryInfo(t.category).label}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [targets, cats, status, region, query])

  const selected = useMemo(() => (selectedId ? (targets.find((t) => t.id === selectedId) ?? null) : null), [targets, selectedId])

  // The selected item stays on the map even when a filter would hide it (e.g. just ticked as done).
  const onMap = useMemo(() => (selected && !filtered.includes(selected) ? [...filtered, selected] : filtered), [filtered, selected])

  const q = query.trim().toLowerCase()
  // While searching, the list shows every match (best name match first), not only what's on screen.
  const searching = q.length > 0
  const list = useMemo(() => {
    const positioned = filtered.filter(hasPosition)
    const unplaced = filtered.filter((t) => !hasPosition(t))
    let sorted: Target[]
    if (searching) sorted = [...positioned].sort((a, b) => searchRank(a, q) - searchRank(b, q) || a.name.localeCompare(b.name))
    else if (onlyInView && view) sorted = sortByDistance(positioned.filter((t) => inView(t, view)), view.center)
    else if (link) sorted = sortByDistance(positioned, link)
    else sorted = sortByRegion(positioned)
    return { sorted, unplaced }
  }, [filtered, onlyInView, view, link, searching, q])

  const select = useCallback((t: Target, fly = true) => {
    setSelectedId(t.id)
    if (fly && hasPosition(t)) {
      control.current?.flyTo(t)
      setDrawer(false)
    }
  }, [])

  // Deep link: #/map?focus=<id>. Makes the item visible (category on, status All) and flies to it.
  const focus = useCallback(
    (id: string) => {
      const t = findMapTarget(id)
      if (!t) {
        setNotice(`This map link points to an item this version doesn't know (${id}).`)
        return
      }
      setCats((c) => (c.has(t.category) ? c : new Set(c).add(t.category)))
      setStatus('all')
      setRegion(null)
      setQuery('')
      setSelectedId(t.id)
      if (hasPosition(t)) control.current?.flyTo(t)
      else setNotice(`${t.name} has no known map position, so it is only in the list.`)
    },
    [],
  )
  useEffect(() => {
    const run = () => {
      const r = parseMapHash(window.location.hash)
      if (r?.focus) focus(r.focus)
    }
    run()
    window.addEventListener('hashchange', run)
    return () => window.removeEventListener('hashchange', run)
  }, [focus])

  const chooseRegion = (r: string | null) => {
    setRegion(r)
    if (!r) return control.current?.fitAll()
    const pts = targets.filter((t) => t.region === r && hasPosition(t)) as { x: number; z: number }[]
    control.current?.fitPoints(pts)
  }

  // ---- actions ------------------------------------------------------------------------------

  const toggleManualItem = (t: Target) => {
    const next = toggleManual(manual.done, t.id)
    manual.set(next)
  }

  const doMark = (t: Target) => {
    const label = `Marked ${t.name} (${noun(t.category, 1)}) as done`
    if (edit(label, (g) => void markDone(g, [t]))) toast(`${label}. Go back to the editor and save your changes to keep them.`)
    setConfirmMark(null)
  }

  const stampOne = (t: Target) => {
    const icon = categoryInfo(t.category).stampIcon
    if (!icon) return
    let placed = 0
    if (edit(`Stamped ${t.name} on the map`, (g) => void (placed = stampTargets(g, [t], icon))) && placed)
      toast('Stamp added. Save your changes in the editor, then open the map in game.')
    else toast('No stamp was placed (no free stamps, or this spot already has one).', 'error')
  }

  const stampPlan = useMemo(() => {
    if (!fromSave || !source!.editable) return null
    const gd = source!.gd
    if (!supportsStamps(gd)) return { supported: false as const }
    const icons = readIcons(gd)
    const candidates = filtered.filter(
      (t) => isMissing(t) && hasPosition(t) && categoryInfo(t.category).stampIcon && !findIconNear(icons, { x: t.x!, y: t.y ?? 0, z: t.z! }),
    )
    const ordered = sortByDistance(candidates, link ?? view?.center ?? null)
    const free = stampBudget(gd).free
    // Dry run on a copy: items on the same spot (a tower and its location) share one stamp.
    const willPlace = free && ordered.length ? placeInOrder(gd.clone(), ordered) : 0
    return { supported: true as const, ordered, free, willPlace }
  }, [fromSave, source, filtered, link, view])

  const placeStamps = () => {
    if (!stampPlan?.supported) return
    let placed = 0
    const label = `Stamped ${plural(stampPlan.willPlace, 'missing place')} from the map`
    edit(label, (g) => void (placed = placeInOrder(g, stampPlan.ordered)))
    toast(placed ? `Placed ${plural(placed, 'stamp')}. Go back to the editor and save your changes to keep them.` : 'No stamps were placed.', placed ? 'info' : 'error')
    setStampAll(false)
  }

  const exportFile = () => {
    const text = exportManual(manual.done)
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `botw-map-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const readImport = async (file: File) => {
    try {
      const r = parseManualImport(await file.text(), manual.known)
      setPendingImport({ done: r.done, from: file.name, unknown: r.unknown })
    } catch (e) {
      toast(e instanceof ImportError ? e.message : 'Could not read that file.', 'error')
    }
  }

  const importFromSave = (s: LoadedSlot) => {
    // The slot open in the editor: use its current state, including edits not saved yet.
    const gd = session?.slot.key === s.key ? session.gd : s.gd!
    const done = new Set(targetsFromSave(gd).filter((t) => t.done && !t.untracked).map((t) => t.id))
    setPendingImport({ done, from: slotLabel(s) })
  }

  const applyImport = () => {
    if (!pendingImport) return
    manual.set(pendingImport.done)
    toast(`Progress replaced: ${plural(pendingImport.done.size, 'item')} ticked.`)
    setPendingImport(null)
  }

  // ---- render -------------------------------------------------------------------------------

  const shown = list.sorted.slice(0, limit)
  const editable = fromSave && source!.editable
  const statusText = (t: Target) => STATE_LABEL[markerState(t)]

  const renderPopup = (t: Target) => {
    const info = categoryInfo(t.category)
    const state = markerState(t)
    const gd = fromSave ? source!.gd : null
    const stamped = gd && hasPosition(t) && supportsStamps(gd) ? !!findIconNear(readIcons(gd), { x: t.x!, y: t.y ?? 0, z: t.z! }) : false
    return (
      // Stop clicks here: React handles them in the popup before Leaflet does, and when the clicked
      // button re-renders away Leaflet would take the click for a map click and close the popup.
      <div className="map-card stack-s" onClick={(e) => e.stopPropagation()}>
        <div className="map-card-head">
          <span className={`map-glyph map-glyph-${state}`} aria-hidden="true">
            <Icon name={MAP_GLYPH[t.category]} size={16} />
          </span>
          <div>
            <strong>{t.name}</strong>
            <div className="faint small">
              {info.label}
              {t.dlc ? ' · DLC' : ''}
            </div>
          </div>
        </div>
        {t.detail && <p className="small">{t.detail}</p>}
        <dl className="map-facts small">
          {t.region && (
            <>
              <dt>Region</dt>
              <dd>{t.region}</dd>
            </>
          )}
          {hasPosition(t) && (
            <>
              <dt>Position</dt>
              <dd className="num">
                X {Math.round(t.x!)}, Z {Math.round(t.z!)}
                {t.y !== undefined ? ` · height ${Math.round(t.y)}` : ''}
              </dd>
            </>
          )}
          <dt>Status</dt>
          <dd>
            <span className={`badge${state === 'done' ? ' badge-done' : state === 'found' ? ' badge-warn' : ''}`}>
              {state === 'done' && <Icon name="check" size={13} />}
              {statusText(t)}
            </span>
            {fromSave ? <span className="faint"> · from your save</span> : t.done && <span className="faint"> · ticked by hand</span>}
          </dd>
        </dl>
        <div className="map-card-actions">
          {!fromSave && !t.untracked && (
            <button type="button" className={`btn btn-s${t.done ? '' : ' btn-primary'}`} aria-pressed={t.done} onClick={() => toggleManualItem(t)}>
              <Icon name={t.done ? 'undo' : 'check'} size={15} /> {t.done ? 'Not found yet' : 'Mark as found'}
            </button>
          )}
          {editable && info.canMarkDone && !t.done && !t.untracked && (
            <button type="button" className="btn btn-s" onClick={() => setConfirmMark(t)}>
              <Icon name="check" size={15} /> Mark as done in save
            </button>
          )}
          {editable && info.stampIcon && !t.done && !t.untracked && hasPosition(t) && supportsStamps(source!.gd) && (
            stamped ? (
              <span className="faint small">Has a stamp on your in-game map</span>
            ) : (
              <button type="button" className="btn btn-s" onClick={() => stampOne(t)}>
                <Icon name="map" size={15} /> Stamp on my in-game map
              </button>
            )
          )}
          {fromSave && !editable && (info.canMarkDone || info.stampIcon) && !t.done && !t.untracked && (
            <span className="faint small">Open this save in the editor (panel, top) to stamp it or mark it as done.</span>
          )}
          {t.untracked && <span className="faint small">The game keeps no record of single Lynels, so they can't be tracked.</span>}
        </div>
      </div>
    )
  }

  const totalShown = list.sorted.length + list.unplaced.length

  return (
    <>
      <div className="map-page">
        <aside className={`map-panel${drawer ? ' is-open' : ''}`} aria-label="Map filters and list">
          <div className="map-panel-head">
            <div style={{ minWidth: 0 }}>
              <h1 className="map-title">Map</h1>
              <span className="faint small">
                {fromSave ? 'Progress from your save' : 'Progress ticked by hand'} · {plural(totalShown, 'item')} match
              </span>
            </div>
            <button type="button" className="btn map-drawer-toggle" aria-expanded={drawer} aria-controls="map-panel-body" onClick={() => setDrawer((d) => !d)}>
              <Icon name={drawer ? 'close' : 'list'} /> {drawer ? 'Close' : 'Filters & list'}
            </button>
          </div>

          <div className="map-panel-body" id="map-panel-body">
            <section className="stack-s">
              <span className="field-label" id={ids.mode}>
                Progress from
              </span>
              <div className="seg" role="radiogroup" aria-labelledby={ids.mode}>
                <button type="button" role="radio" aria-checked={mode === 'save'} disabled={!readable.length} onClick={() => setMode('save')}>
                  My save
                </button>
                <button type="button" role="radio" aria-checked={mode === 'manual'} onClick={() => setMode('manual')}>
                  Track by hand
                </button>
              </div>

              {mode === 'save' && !source && (
                <Notice>
                  No save is loaded.{' '}
                  <button type="button" className="linkish" onClick={onLoadSave}>
                    Open your save folder
                  </button>{' '}
                  to see your progress here, or track by hand.
                </Notice>
              )}

              {fromSave && (
                <>
                  {(readable.length > 1 || session) && (
                    <div className="field">
                      <label className="field-label" htmlFor={ids.slot}>
                        Save
                      </label>
                      <select id={ids.slot} className="input" value={source!.slot.key} onChange={(e) => setSlotKey(e.target.value)}>
                        {readable.map((s) => (
                          <option key={s.key} value={s.key}>
                            {session?.slot.key === s.key ? 'Open in editor · ' : ''}
                            {slotLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {readable.length === 1 && !session && <span className="muted small">{slotLabel(source!.slot)}</span>}
                  <span className="faint small">
                    {link ? 'Link marks where you saved.' : 'Link was inside a shrine or Divine Beast when you saved, so his position is not shown.'}
                  </span>
                  {editable ? (
                    <div className="panel stack-s">
                      <span className="small">
                        {session!.dirty ? (
                          <strong>
                            {plural(session!.changes.length, 'unsaved change')} in this save.
                          </strong>
                        ) : (
                          'This save is open in the editor.'
                        )}{' '}
                        Stamps and “Mark as done” change the save in the editor; they are kept only when you save there.
                      </span>
                      <div className="row" style={{ gap: 'var(--s2)' }}>
                        <button type="button" className="btn btn-s" disabled={!session!.history.length} onClick={undo}>
                          <Icon name="undo" size={15} /> Undo
                        </button>
                        <button type="button" className="btn btn-s" onClick={onOpenEditor}>
                          <Icon name="back" size={15} /> Back to editor{session!.dirty ? ' to save' : ''}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-s"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => {
                        // Opening another slot replaces the one in the editor; don't drop its unsaved edits silently.
                        if (session?.dirty && !window.confirm('You have unsaved changes in the save open in the editor. Open this save instead and drop them?')) return
                        openSlot(source!.slot)
                        setSlotKey(null)
                      }}
                    >
                      <Icon name="slate" size={15} /> Open this save in the editor
                    </button>
                  )}
                </>
              )}

              {mode === 'manual' && (
                <div className="stack-s">
                  <span className="faint small">
                    Tick items in the list or on the map as you find them. Stored in this browser only ({plural(manual.done.size, 'item')} ticked).
                  </span>
                  {manual.storeFailed && <Notice kind="warn">This browser did not store your ticks (private window or full storage). Export them to keep them.</Notice>}
                  <div className="row" style={{ gap: 'var(--s2)' }}>
                    {readable.length > 0 && (
                      <button type="button" className="btn btn-s" onClick={() => importFromSave(source?.slot ?? readable[0])}>
                        <Icon name="upload" size={15} /> Import from loaded save
                      </button>
                    )}
                    <button type="button" className="btn btn-s" onClick={exportFile} disabled={!manual.done.size}>
                      <Icon name="download" size={15} /> Export progress
                    </button>
                    <button type="button" className="btn btn-s" onClick={() => fileInput.current?.click()}>
                      <Icon name="folder" size={15} /> Import progress
                    </button>
                    <button type="button" className="btn btn-s btn-ghost" onClick={() => setConfirmReset(true)} disabled={!manual.done.size}>
                      <Icon name="trash" size={15} /> Reset
                    </button>
                    <input
                      ref={fileInput}
                      type="file"
                      accept="application/json,.json"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (f) void readImport(f)
                      }}
                    />
                  </div>
                  {readable.length > 1 && <span className="faint small">Import uses the save picked under “My save” (newest by default).</span>}
                </div>
              )}
            </section>

            <section className="stack-s" aria-labelledby={ids.cats}>
              <span className="field-label" id={ids.cats}>
                Show on map
              </span>
              <ul className="map-cats">
                {MAP_CATEGORIES.map((c) => {
                  const n = counts.get(c.id)!
                  const on = cats.has(c.id)
                  return (
                    <li key={c.id}>
                      <label className="map-cat">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            setCats((s) => {
                              const next = new Set(s)
                              if (on) next.delete(c.id)
                              else next.add(c.id)
                              return next
                            })
                          }
                        />
                        <span className="map-glyph map-glyph-missing" aria-hidden="true">
                          <Icon name={MAP_GLYPH[c.id]} size={14} />
                        </span>
                        <span className="map-cat-label">{c.label}</span>
                        <span className="num small muted">
                          {n.done}/{n.total}
                        </span>
                      </label>
                      <Progress done={n.done} total={n.total} label={`${c.label}: ${n.done} of ${n.total} done`} />
                    </li>
                  )
                })}
              </ul>
              <div className="row" style={{ gap: 'var(--s2)' }}>
                <button type="button" className="btn btn-s btn-ghost" onClick={() => setCats(new Set(MAP_CATEGORIES.map((c) => c.id)))}>
                  All
                </button>
                <button type="button" className="btn btn-s btn-ghost" onClick={() => setCats(new Set())}>
                  None
                </button>
              </div>
            </section>

            <section className="stack-s">
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <div className="stack-s">
                  <span className="field-label" id={ids.status}>
                    Status
                  </span>
                  <div className="chips" role="group" aria-labelledby={ids.status}>
                    {(['missing', 'done', 'all'] as const).map((s) => (
                      <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
                        {s === 'missing' ? 'Missing' : s === 'done' ? 'Done' : 'All'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field" style={{ flex: 1, minWidth: 140 }}>
                  <label className="field-label" htmlFor={ids.region}>
                    Region
                  </label>
                  <select id={ids.region} className="input" value={region ?? ''} onChange={(e) => chooseRegion(e.target.value || null)}>
                    <option value="">All regions</option>
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label className="field-label" htmlFor={ids.search}>
                  Search
                </label>
                <input
                  id={ids.search}
                  className="input"
                  type="search"
                  value={query}
                  placeholder="Name, puzzle, place or region"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    const first = list.sorted[0]
                    if (first) select(first)
                  }}
                />
                {query && <span className="field-hint">Enter jumps to the first match.</span>}
              </div>
              {stampPlan && (
                stampPlan.supported ? (
                  <button type="button" className="btn btn-s" style={{ alignSelf: 'flex-start' }} disabled={!stampPlan.ordered.length} onClick={() => setStampAll(true)}>
                    <Icon name="map" size={15} /> Stamp these missing places on my in-game map
                  </button>
                ) : (
                  <span className="faint small">This save has no map stamp data the editor can read, so stamps can't be placed.</span>
                )
              )}
            </section>

            <section className="stack-s" aria-label="Items">
              <div className="row-between">
                <label className="check small">
                  <input type="checkbox" checked={onlyInView} disabled={searching} onChange={(e) => setOnlyInView(e.target.checked)} /> Only what's on screen
                </label>
                <span className="faint small" aria-live="polite">
                  {plural(list.sorted.length, searching ? 'match' : 'item', searching ? 'matches' : 'items')}
                  {onlyInView && !searching ? ' on screen' : ''}
                </span>
              </div>
              {notice && (
                <Notice kind="warn">
                  {notice}{' '}
                  <button type="button" className="linkish" onClick={() => setNotice(null)}>
                    Dismiss
                  </button>
                </Notice>
              )}
              {totalShown === 0 ? (
                <p className="empty small">
                  {cats.size === 0
                    ? 'No categories are switched on.'
                    : status === 'missing' && !query && !region
                      ? 'Nothing missing in the categories shown.'
                      : 'Nothing matches. Try another filter, region or search.'}
                </p>
              ) : list.sorted.length === 0 && onlyInView && !searching ? (
                <p className="empty small">Nothing on screen. Zoom out or move the map.</p>
              ) : null}
              <ul className="map-list">
                {shown.map((t) => (
                  <ListRow key={t.id} t={t} selected={t.id === selectedId} manual={!fromSave} onSelect={() => select(t)} onToggle={() => toggleManualItem(t)} />
                ))}
              </ul>
              {list.sorted.length > limit && (
                <button type="button" className="btn btn-s" onClick={() => setLimit((l) => l + PAGE)}>
                  Show {Math.min(PAGE, list.sorted.length - limit)} more ({list.sorted.length - limit} hidden)
                </button>
              )}
              {list.unplaced.length > 0 && (
                <>
                  <span className="field-label">No map position</span>
                  <ul className="map-list">
                    {list.unplaced.map((t) => (
                      <ListRow key={t.id} t={t} selected={t.id === selectedId} manual={!fromSave} onSelect={() => setSelectedId(t.id)} onToggle={() => toggleManualItem(t)} />
                    ))}
                  </ul>
                </>
              )}
            </section>

            <p className="faint small">
              Map pictures: the game's map, via the objmap.zeldamods.org tile set. Positions are world X / Z in metres.
            </p>
          </div>
        </aside>

        <div className="map-stage">
          <LeafletMap
            items={onMap}
            link={link}
            selected={selected}
            onSelect={setSelectedId}
            onView={setView}
            renderPopup={renderPopup}
            controlRef={control}
            onTiles={setTiles}
            label="Map of Hyrule. Every marker is also in the list in the panel."
          />
          <div className="map-tools">
            <button type="button" className="btn" onClick={() => control.current?.fitAll()} aria-label="Show the whole map">
              <Icon name="expand" />
            </button>
            {link && (
              <button type="button" className="btn" onClick={() => control.current?.flyTo(link, 5)} aria-label="Go to Link">
                <Icon name="target" /> Link
              </button>
            )}
          </div>
          {tiles.loading && tiles.loaded === 0 && tiles.failed === 0 && <div className="map-status">Loading the map…</div>}
          {tiles.failed > 0 && (
            <div className="map-status map-status-error" role="alert">
              {plural(tiles.failed, 'map picture')} failed to load. Markers and the list still work.{' '}
              <button type="button" className="linkish" onClick={() => control.current?.retryTiles()}>
                Try again
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Outside .map-page: its isolated stacking context would put dialogs under the map panes. */}
      {confirmMark && (
        <Modal title={`Mark “${confirmMark.name}” as done?`} onClose={() => setConfirmMark(null)}>
          <div className="stack">
            <Notice kind="warn">This is a cheat. The game will treat it as found or finished, as if you had done it yourself.</Notice>
            <p className="muted small">
              The editor makes the same changes the game makes (for example a Korok also adds a Korok Seed; a shrine also adds a Spirit Orb). You can undo
              until you save. Go back to the editor and use Save changes to keep it; a backup of the original slot is downloaded before the first save.
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmMark(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => doMark(confirmMark)}>
                <Icon name="check" /> Mark as done
              </button>
            </div>
          </div>
        </Modal>
      )}

      {stampAll && stampPlan?.supported && (
        <Modal title="Stamp missing places on my in-game map" onClose={() => setStampAll(false)}>
          <div className="stack">
            {stampPlan.free === 0 ? (
              <p>No free stamps. The game shows up to 100 stamps; remove some (in game, or on the editor's Map stamps tab) and try again.</p>
            ) : (
              <p>
                Will place <strong className="num">{plural(stampPlan.willPlace, 'stamp')}</strong> for the {plural(stampPlan.ordered.length, 'missing place')} matching
                your filters that have no stamp yet, {link ? 'nearest to where you saved' : 'nearest to the middle of the map view'} first.{' '}
                {plural(stampPlan.free, 'stamp is', 'stamps are')} free; places on the same spot share one stamp.
              </p>
            )}
            <ul className="muted small" style={{ margin: 0, paddingLeft: 'var(--s5)' }}>
              <li>Each category gets its usual stamp: leaf for Koroks, star for shrines, skull for bosses, chest for the rest.</li>
              <li>Your own stamps and pins are never touched. Places that already have a stamp are skipped.</li>
              <li>You can undo this until you save. Save in the editor to keep the stamps.</li>
            </ul>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setStampAll(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={!stampPlan.willPlace} onClick={placeStamps}>
                <Icon name="map" /> Place {plural(stampPlan.willPlace, 'stamp')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmReset && (
        <Modal title="Reset hand-ticked progress?" onClose={() => setConfirmReset(false)}>
          <div className="stack">
            <p>
              This clears all {plural(manual.done.size, 'ticked item')} stored in this browser. It can't be undone; export your progress first if you may want
              it back.
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  manual.reset()
                  setConfirmReset(false)
                  toast('Hand-ticked progress cleared.')
                }}
              >
                <Icon name="trash" /> Reset progress
              </button>
            </div>
          </div>
        </Modal>
      )}

      {pendingImport && (
        <Modal title="Replace your hand-ticked progress?" onClose={() => setPendingImport(null)}>
          <div className="stack">
            <p>
              Import {plural(pendingImport.done.size, 'finished item')} from <strong>{pendingImport.from}</strong>. This replaces the{' '}
              {plural(manual.done.size, 'item')} ticked now.
            </p>
            {!!pendingImport.unknown && (
              <p className="muted small">{plural(pendingImport.unknown, 'entry', 'entries')} in the file are not known to this version and are skipped.</p>
            )}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setPendingImport(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={applyImport}>
                <Icon name="check" /> Replace progress
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function ListRow({ t, selected, manual, onSelect, onToggle }: { t: Target; selected: boolean; manual: boolean; onSelect: () => void; onToggle: () => void }) {
  const state = markerState(t)
  const pos = fmtPos(t)
  return (
    <li className={`map-row${selected ? ' is-selected' : ''}`}>
      <button type="button" className="map-row-main" onClick={onSelect} aria-current={selected || undefined}>
        <span className={`map-glyph map-glyph-${state}`} aria-hidden="true">
          <Icon name={MAP_GLYPH[t.category]} size={14} />
        </span>
        <span className="map-row-text">
          <span className="map-row-name">
            {t.name}
            {t.dlc && <span className="badge">DLC</span>}
          </span>
          <span className="faint small">
            {categoryInfo(t.category).label}
            {t.detail ? ` · ${t.detail}` : ''}
          </span>
          <span className="faint small">
            {t.region ?? 'No region'}
            {pos ? ` · ${pos}` : ''} · <span className={state === 'done' ? 'map-done-text' : undefined}>{STATE_LABEL[state]}</span>
          </span>
        </span>
      </button>
      {manual && !t.untracked && (
        <button
          type="button"
          className={`map-tick${t.done ? ' is-on' : ''}`}
          aria-pressed={t.done}
          aria-label={`${t.name}: found`}
          title={t.done ? 'Found (tap to undo)' : 'Mark as found'}
          onClick={onToggle}
        >
          <Icon name="check" size={18} />
        </button>
      )}
    </li>
  )
}
