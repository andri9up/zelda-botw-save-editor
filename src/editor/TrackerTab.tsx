import { useId, useMemo, useState } from 'react'
import {
  CATEGORIES,
  REGIONS,
  getTargets,
  linkWorldPosition,
  markDone,
  progress,
  sortByDistance,
  type CategoryId,
  type CategoryInfo,
  type Target,
} from '../lib/save/completion'
import { supportsStamps } from '../lib/save/stamps'
import { Icon } from '../ui/Icon'
import { Modal, Notice, Progress } from '../ui/controls'
import type { TabProps } from './types'
import { NoStampsNotice, StampGlyph, StampPlacer } from './tracker/StampPlacer'
import { fmtPos, noun, plural, sortByRegion } from './tracker/plan'
import { mapHash } from '../lib/map/route'

const PAGE = 200

type Status = 'missing' | 'done' | 'all'

/** What "Mark as done" changes, per category (mirrors markDone in completion.ts). */
const EFFECTS: Partial<Record<CategoryId, string[]>> = {
  koroks: ['Sets each Korok’s found flag.', 'Raises the Korok Seed counter by the same number.', 'Adds the same number of Korok Seeds to your inventory.'],
  shrines: [
    'Marks each shrine as found, entered and finished.',
    'Raises the finished-shrines counter and gives one Spirit Orb per base-game shrine (up to 124 held).',
    'Champions’ Ballad shrines give no Spirit Orb.',
  ],
  locations: ['Marks each place as discovered, so it counts toward map completion.'],
  bosses: ['Marks each Hinox, Stone Talus or Molduga as defeated.', 'Raises that monster type’s defeat counter.'],
  compendium: ['Registers each entry in the Hyrule Compendium.', 'No photo is added.'],
}

/** Why some categories can't be marked as done here. */
const GUIDE_NOTE: Partial<Record<CategoryId, string>> = {
  towers: 'Activate towers in game; the editor only lists them.',
  sideQuests: 'Quests change many story flags; finish them in game.',
  shrineQuests: 'Quests change many story flags; finish them in game.',
  mainQuests: 'Quests change many story flags; finish them in game.',
  memories: 'Find memories in game; the editor only lists them.',
  beasts: 'Free the Divine Beasts in game; the editor only lists them.',
}

interface CategoryData {
  info: CategoryInfo
  targets: Target[]
  done: number
  total: number
  dlc: number
  untracked: number
}

export function TrackerTab({ gd, edit, toast }: TabProps) {
  const [openId, setOpenId] = useState<CategoryId | null>(null)
  const data = useMemo<CategoryData[]>(
    () =>
      CATEGORIES.map((info) => {
        const targets = getTargets(gd, info.id)
        const p = progress(targets)
        return {
          info,
          targets,
          ...p,
          dlc: targets.filter((t) => t.dlc).length,
          untracked: targets.filter((t) => t.untracked).length,
        }
      }),
    [gd],
  )

  const open = data.find((d) => d.info.id === openId)
  if (open) return <CategoryDetail key={open.info.id} data={open} gd={gd} edit={edit} toast={toast} onBack={() => setOpenId(null)} />

  return (
    <div className="stack-l">
      <div className="stack-s">
        <p className="muted">What’s left for 100% in this save. Open a category to see each missing item, its region and where it is.</p>
        <p className="small num" role="group" aria-label="Summary" style={{ display: 'flex', flexWrap: 'wrap', columnGap: 'var(--s2)', rowGap: 2 }}>
          {data.map((d, i) => (
            <span key={d.info.id} className="nowrap">
              {i > 0 && <span className="faint" aria-hidden="true">·&nbsp;</span>}
              {d.info.label} {d.done}/{d.total}
            </span>
          ))}
        </p>
      </div>
      <ul className="grid-3" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {data.map((d) => (
          <li key={d.info.id}>
            <button
              type="button"
              className="card card-tight stack-s"
              style={{ width: '100%', height: '100%', textAlign: 'left', color: 'inherit', font: 'inherit', cursor: 'pointer' }}
              onClick={() => setOpenId(d.info.id)}
              aria-label={`${d.info.label}: ${d.done} of ${d.total} done${d.dlc ? `, ${d.dlc} DLC entries listed but not counted` : ''}${d.untracked ? `, ${d.untracked} not tracked` : ''}. Open list`}
            >
              <span className="row-between">
                <strong className="row" style={{ gap: 'var(--s2)' }}>
                  {d.info.stampIcon && <StampGlyph icon={d.info.stampIcon} />}
                  {d.info.label}
                </strong>
                <span className="num">
                  {d.done} / {d.total}
                </span>
              </span>
              <Progress done={d.done} total={d.total} label={`${d.info.label} progress`} />
              <span className="faint small">{d.info.blurb}</span>
              {(d.dlc > 0 || d.untracked > 0) && (
                <span className="row small" style={{ gap: 'var(--s2)' }}>
                  {d.dlc > 0 && <span className="badge">DLC · {d.dlc} listed, not counted</span>}
                  {d.untracked > 0 && <span className="badge">{d.untracked} not tracked</span>}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function CategoryDetail({
  data,
  gd,
  edit,
  toast,
  onBack,
}: Pick<TabProps, 'gd' | 'edit' | 'toast'> & { data: CategoryData; onBack: () => void }) {
  const { info, targets } = data
  const ids = { search: useId(), region: useId(), status: useId() }
  const [status, setStatusRaw] = useState<Status>('missing')
  const [region, setRegionRaw] = useState<string | null>(null)
  const [query, setQueryRaw] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [confirm, setConfirm] = useState<{ items: Target[]; bulk: boolean } | null>(null)
  const [stamping, setStamping] = useState(false)
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setLimit(PAGE)
  }
  const setStatus = reset(setStatusRaw)
  const setRegion = reset(setRegionRaw)
  const setQuery = reset(setQueryRaw)

  const link = useMemo(() => linkWorldPosition(gd), [gd])
  const regions = useMemo(() => REGIONS.filter((r) => targets.some((t) => t.region === r)), [targets])
  const hasPositions = targets.some((t) => t.x !== undefined)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const match = targets.filter((t) => {
      if (status === 'missing' && (t.done || t.untracked)) return false
      if (status === 'done' && !t.done) return false
      if (region && t.region !== region) return false
      if (q && !`${t.name} ${t.detail ?? ''} ${t.region ?? ''}`.toLowerCase().includes(q)) return false
      return true
    })
    if (!link) return sortByRegion(match)
    const todo = match.filter((t) => !t.done && !t.untracked)
    const rest = match.filter((t) => t.done || t.untracked)
    return [...sortByDistance(todo, link), ...sortByRegion(rest)]
  }, [targets, status, region, query, link])

  // Bulk skips DLC entries (the player may not own the DLC); they can still be marked one by one.
  const markable = info.canMarkDone ? shown.filter((t) => !t.done && !t.untracked && !t.dlc) : []
  const dlcShown = info.canMarkDone ? shown.filter((t) => !t.done && t.dlc).length : 0
  const where = region ? ` in ${region}` : ''

  const doMark = (items: Target[]) => {
    const n = items.length
    const label = `Marked ${n} ${noun(info.id, n)}${where} as done`
    let ran = false
    if (edit(label, (g) => void (markDone(g, items), (ran = true)))) toast(`${label}. Save your changes to keep them.`)
    else if (ran) toast('Nothing changed. Those items were already done.', 'error')
    setConfirm(null)
  }

  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={onBack} autoFocus>
          <Icon name="back" /> All categories
        </button>
      </div>

      <div className="stack-s">
        <div className="row-between">
          <h3 className="row" style={{ gap: 'var(--s2)' }}>
            {info.stampIcon && <StampGlyph icon={info.stampIcon} />}
            {info.label}
          </h3>
          <span className="num">
            {data.done} / {data.total} done
          </span>
        </div>
        <Progress done={data.done} total={data.total} label={`${info.label} progress`} />
        <p className="muted small">
          {info.blurb}
          {data.dlc > 0 && ` DLC entries are listed but not counted in ${data.total}.`}
        </p>
      </div>

      <div className="row" style={{ alignItems: 'flex-end', gap: 'var(--s4)' }}>
        <div className="stack-s">
          <span className="field-label" id={ids.status}>
            Show
          </span>
          <div className="chips" role="group" aria-labelledby={ids.status}>
            {(['missing', 'done', 'all'] as const).map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
                {s === 'missing' ? 'Missing' : s === 'done' ? 'Done' : 'All'}
              </button>
            ))}
          </div>
        </div>
        {regions.length > 0 && (
          <div className="field">
            <label className="field-label" htmlFor={ids.region}>
              Region
            </label>
            <select id={ids.region} className="input" value={region ?? ''} onChange={(e) => setRegion(e.target.value || null)}>
              <option value="">All regions</option>
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field" style={{ flex: 1, minWidth: 200 }}>
          <label className="field-label" htmlFor={ids.search}>
            Search
          </label>
          <input id={ids.search} className="input" type="search" value={query} placeholder="Name, place or region" onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      <div className="row-between">
        <span className="muted small" aria-live="polite">
          {plural(shown.length, 'item')} shown
          {hasPositions && status !== 'done' && (link ? ' · missing ones nearest to where you saved first' : ' · sorted by region')}
          {hasPositions && ' · Position is the world position (X, Z)'}
        </span>
        <div className="row">
          {info.stampIcon && (
            <button type="button" className="btn" onClick={() => setStamping(true)}>
              <Icon name="map" /> Stamp these on my map
            </button>
          )}
          {info.canMarkDone && (
            <button type="button" className="btn" disabled={!markable.length} onClick={() => setConfirm({ items: markable, bulk: true })}>
              <Icon name="check" /> Mark all {markable.length} shown as done
            </button>
          )}
        </div>
      </div>

      {!info.canMarkDone && GUIDE_NOTE[info.id] && <Notice kind="plain">{GUIDE_NOTE[info.id]}</Notice>}

      {shown.length === 0 ? (
        <p className="empty">
          {status === 'missing' && !query && !region
            ? `Nothing missing. Every ${noun(info.id, 1)} that counts is done.`
            : 'Nothing matches. Try another filter, region or search.'}
        </p>
      ) : (
        <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {shown.slice(0, limit).map((t) => (
            <Row key={t.id} t={t} canMark={info.canMarkDone} onMark={() => setConfirm({ items: [t], bulk: false })} />
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>
            Show {Math.min(PAGE, shown.length - limit)} more ({shown.length - limit} hidden)
          </button>
        </div>
      )}

      {confirm && (
        <Modal
          title={`Mark ${confirm.items.length === 1 ? `“${confirm.items[0].name}”` : `${confirm.items.length} ${noun(info.id, confirm.items.length)}`} as done?`}
          onClose={() => setConfirm(null)}
        >
          <div className="stack">
            <Notice kind="warn">This is a cheat. The game will treat these as found or finished, as if you had done them yourself.</Notice>
            <div className="stack-s">
              <strong>What changes in your save</strong>
              <ul className="muted" style={{ margin: 0, paddingLeft: 'var(--s5)' }}>
                {(EFFECTS[info.id] ?? []).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
            {confirm.bulk && dlcShown > 0 && (
              <p className="muted small">
                {plural(dlcShown, 'DLC entry', 'DLC entries')} in this list {dlcShown === 1 ? 'is' : 'are'} left as {dlcShown === 1 ? 'it is' : 'they are'}. Mark
                them one by one if you own the DLC.
              </p>
            )}
            <p className="muted small">You can undo this until you save. The editor downloads a backup of the original slot before the first save.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => doMark(confirm.items)}>
                <Icon name="check" /> Mark {plural(confirm.items.length, noun(info.id, 1), noun(info.id, 2))} as done
              </button>
            </div>
          </div>
        </Modal>
      )}

      {stamping && (
        <Modal title={`Stamp missing ${noun(info.id, 2)} on my map`} wide onClose={() => setStamping(false)}>
          {supportsStamps(gd) ? (
            <div className="stack">
              <p className="muted">Places stamps on your in-game map for {noun(info.id, 2)} you haven’t found yet. Your own stamps and pins are never touched.</p>
              <StampPlacer gd={gd} edit={edit} toast={toast} category={info.id} initialRegion={region} onPlaced={() => setStamping(false)} />
            </div>
          ) : (
            <NoStampsNotice />
          )}
        </Modal>
      )}
    </div>
  )
}

function Row({ t, canMark, onMark }: { t: Target; canMark: boolean; onMark: () => void }) {
  const pos = fmtPos(t)
  return (
    <li className="list-row">
      <div style={{ flex: 1, minWidth: 0 }} className="stack-s">
        <span className="row" style={{ gap: 'var(--s2)' }}>
          <strong>{t.name}</strong>
          {t.dlc && <span className="badge">DLC</span>}
        </span>
        {t.detail && <span className="muted small">{t.detail}</span>}
      </div>
      {(t.region || pos) && (
        <div className="small muted num" style={{ textAlign: 'right', minWidth: 140 }}>
          {t.region && <div>{t.region}</div>}
          {pos && <div className="faint">Position {pos}</div>}
        </div>
      )}
      <StatusBadge t={t} />
      {pos && (
        <a className="btn btn-s btn-ghost" href={mapHash({ focus: t.id })} aria-label={`Show ${t.name} on the map`}>
          <Icon name="map" size={15} /> Show on map
        </a>
      )}
      {canMark && (
        <div style={{ minWidth: 112, textAlign: 'right' }}>
          {!t.done && !t.untracked && (
            <button type="button" className="btn btn-s" onClick={onMark} aria-label={`Mark ${t.name} as done`}>
              Mark done
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function StatusBadge({ t }: { t: Target }) {
  if (t.untracked) return <span className="badge">Not tracked</span>
  if (t.done)
    return (
      <span className="badge badge-done">
        <Icon name="check" size={13} /> Done
      </span>
    )
  if (t.discovered)
    return (
      <span className="badge badge-warn">
        <Icon name="eye" size={13} /> Found, not finished
      </span>
    )
  return (
    <span className="badge">
      <Icon name="minus" size={13} /> Missing
    </span>
  )
}
