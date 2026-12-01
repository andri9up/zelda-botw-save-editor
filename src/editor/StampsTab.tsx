import { useMemo, useState } from 'react'
import { CATEGORIES, editorStamps, unstampTargets, type CategoryId } from '../lib/save/completion'
import { ICON_LABEL, isPin, readIcons, stampBudget, supportsStamps, type MapIcon, type StampIcon } from '../lib/save/stamps'
import { Icon, type IconName } from '../ui/Icon'
import { Modal } from '../ui/controls'
import type { TabProps } from './types'
import { NoStampsNotice, StampGlyph, StampPlacer } from './tracker/StampPlacer'
import { STAMP_CATEGORIES, cleanupFinished, removableFinished, dryRun, editorStampSlots, fmtPos, groupByCategoryRegion, noun, plural } from './tracker/plan'

const ICON_BY_NO: Record<number, IconName> = { 31: 'star', 32: 'chest', 33: 'skull', 34: 'leaf' }

const LEGEND: { icon: StampIcon; categories: string[] }[] = (['leaf', 'star', 'skull', 'chest'] as const).map((icon) => ({
  icon,
  categories: CATEGORIES.filter((c) => c.stampIcon === icon).map((c) => c.label),
}))

export function StampsTab({ gd, edit, toast }: TabProps) {
  const [category, setCategory] = useState<CategoryId>('koroks')
  const [confirmRemoveAll, setConfirmRemoveAll] = useState(false)
  const supported = supportsStamps(gd)
  const budget = useMemo(() => stampBudget(gd), [gd])
  const icons = useMemo(() => readIcons(gd), [gd])
  const finished = useMemo(() => (supported ? removableFinished(gd) : []), [gd, supported])
  const ours = useMemo(() => (supported ? editorStamps(gd) : []), [gd, supported])
  const ourSlots = useMemo(() => editorStampSlots(gd, icons), [gd, icons])

  if (!supported) {
    return (
      <div className="stack">
        <Intro />
        <NoStampsNotice />
      </div>
    )
  }

  const cleanup = (refill: boolean) => {
    const preview = dryRun(gd, (g) => cleanupFinished(g, finished, refill))
    const label = refill
      ? `Replaced ${plural(preview.removed, 'stamp')} on finished places with ${preview.added} new ${preview.added === 1 ? 'one' : 'ones'}`
      : `Removed ${plural(preview.removed, 'stamp')} on finished places`
    if (edit(label, (g) => void cleanupFinished(g, finished, refill))) toast(`${label}. Save your changes, then open the map in game.`)
  }

  const removeAll = () => {
    const n = dryRun(gd, (g) => unstampTargets(g, ours))
    let removed = 0
    if (edit(`Removed ${plural(n, 'editor stamp')}`, (g) => (removed = unstampTargets(g, ours)))) {
      toast(`Removed ${plural(removed, 'stamp')}. Your own stamps and pins are untouched.`)
    }
    setConfirmRemoveAll(false)
  }

  const groups = groupByCategoryRegion(finished)
  const kept = icons.filter((i) => !ourSlots.has(i.slot))
  const editorIcons = icons.filter((i) => ourSlots.has(i.slot))

  return (
    <div className="stack-l">
      <div className="stack">
        <Intro />
        <p className="num" role="group" aria-label="Stamp budget">
          <strong>{plural(budget.stamps, 'stamp')} used</strong> · <strong>{budget.free} free</strong> (the game shows up to 100) ·{' '}
          {plural(budget.pins, 'pin')}
        </p>
      </div>

      {finished.length > 0 && (
        <section className="card stack" aria-labelledby="stamps-cleanup">
          <h3 id="stamps-cleanup" className="row" style={{ gap: 'var(--s2)' }}>
            <Icon name="check" /> {finished.length === 1 ? '1 stamped place is done now' : `${finished.length} stamped places are done now`}
          </h3>
          <p className="muted">
            {groups
              .map((g) => `${plural(g.targets.length, noun(g.category, 1), noun(g.category, 2))}${g.region ? ` in ${g.region}` : ''}`)
              .join(' · ')}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => cleanup(false)}>
              <Icon name="trash" /> Remove those stamps
            </button>
            <button type="button" className="btn btn-primary" onClick={() => cleanup(true)}>
              <Icon name="map" /> Remove them and stamp the next missing ones
            </button>
          </div>
          <span className="faint small">The refill uses the same category and region as each removed stamp, nearest first.</span>
        </section>
      )}

      <section className="card stack" aria-labelledby="stamps-place">
        <h3 id="stamps-place">Place stamps</h3>
        <div className="stack-s">
          <span className="field-label" id="stamps-category">
            What to stamp
          </span>
          <div className="chips" role="group" aria-labelledby="stamps-category">
            {STAMP_CATEGORIES.map((c) => (
              <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                <span className="row" style={{ gap: 6, display: 'inline-flex' }}>
                  <StampGlyph icon={c.stampIcon!} size={14} />
                  {c.label}
                </span>
              </button>
            ))}
          </div>
        </div>
        <StampPlacer key={category} gd={gd} edit={edit} toast={toast} category={category} />
        <div className="stack-s">
          <span className="field-label">Icons used</span>
          <ul className="row small muted" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 'var(--s4)' }}>
            {LEGEND.map((l) => (
              <li key={l.icon} className="row" style={{ gap: 6 }}>
                <StampGlyph icon={l.icon} size={15} />
                <span>
                  <span style={{ textTransform: 'capitalize' }}>{l.icon}</span>: {l.categories.join(', ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card stack" aria-labelledby="stamps-editor">
        <div className="row-between">
          <h3 id="stamps-editor">
            Stamps placed by this editor: <span className="num">{ours.length}</span>
          </h3>
          <button type="button" className="btn btn-danger" disabled={!ours.length} onClick={() => setConfirmRemoveAll(true)}>
            <Icon name="trash" /> Remove all editor stamps
          </button>
        </div>
        <p className="muted small">
          A stamp counts as the editor’s when it sits exactly on a known 100% place with that category’s icon. Stamps anywhere else and all pins are yours and
          are never changed.
        </p>
      </section>

      <section className="card stack" aria-labelledby="stamps-current">
        <h3 id="stamps-current">On your map now</h3>
        {icons.length === 0 ? (
          <p className="empty">Your map has no stamps or pins yet.</p>
        ) : (
          <div className="grid-2">
            <IconList title={`Your stamps & pins (kept) · ${kept.length}`} icons={kept} empty="None. Everything on the map was placed by this editor." />
            <IconList title={`Editor stamps · ${editorIcons.length}`} icons={editorIcons} empty="None yet. Place some above." />
          </div>
        )}
      </section>

      {confirmRemoveAll && (
        <Modal title={`Remove ${plural(ours.length, 'editor stamp')}?`} onClose={() => setConfirmRemoveAll(false)}>
          <div className="stack">
            <p>
              This removes every stamp that sits exactly on a known 100% place with that category’s icon. Your other stamps and all pins stay.
            </p>
            <p className="muted small">
              If you once put the same icon on one of those exact spots yourself, that stamp is removed too. You can undo this until you save.
            </p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmRemoveAll(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={removeAll}>
                <Icon name="trash" /> Remove {plural(ours.length, 'stamp')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Intro() {
  return (
    <p className="muted">
      Put stamps on your in-game map for things you haven’t found yet, then follow them in game. Your own stamps and pins are never touched.
    </p>
  )
}

function iconText(icon: number) {
  if (isPin(icon)) return 'Pin'
  const l = ICON_LABEL[icon]
  return !l || l === 'Stamp' ? 'Stamp' : `${l} stamp`
}

function IconList({ title, icons, empty }: { title: string; icons: MapIcon[]; empty: string }) {
  return (
    <div className="stack-s">
      <h4>{title}</h4>
      {icons.length === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 360, overflow: 'auto' }}>
          {icons.map((i) => (
            <li key={i.slot} className="list-row small">
              <Icon name={isPin(i.icon) ? 'pin' : (ICON_BY_NO[i.icon] ?? 'map')} size={16} />
              <span style={{ flex: 1 }}>{iconText(i.icon)}</span>
              <span className="muted num">Position {fmtPos(i)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
