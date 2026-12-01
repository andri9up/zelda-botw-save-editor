import { useEffect, useState } from 'react'
import { useSession, type LoadedSlot } from '../state/session'
import { formatDateTime, formatPlayTime, formatRelative } from '../lib/save/slot'
import { SaveOpener } from './SaveOpener'
import { Icon } from '../ui/Icon'
import { Notice } from '../ui/controls'
import type { Prefs } from '../state/prefs'

function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

function folderLabel(slot: LoadedSlot, multi: boolean) {
  if (!multi) return null
  const id = slot.folder.rootDir.split('/').pop() ?? ''
  return /^[0-9a-f]{32}$/i.test(id) ? `Player profile ${id.slice(0, 6)}…` : slot.folder.rootDir || 'Picked folder'
}

export function SavesPage({ onOpen, onOpenGuide }: { onOpen: () => void; onOpenGuide: () => void; prefs: Prefs }) {
  const { slots, folders, openSlot } = useSession()
  const now = useNow()
  const good = slots.filter((s) => !s.error)
  const newest = good[0]
  const multi = folders.length > 1
  const anyFileTimeOnly = good.some((s) => s.whenSource === 'file')

  return (
    <div className="page stack-l">
      <section className="stack">
        <h1>Which save do you want to edit?</h1>
        <p className="muted" style={{ fontSize: 16 }}>
          Saves are sorted by when you made them, newest first. If you just played, pick the one marked <span className="badge badge-accent">Newest</span>.
        </p>
        {multi && (
          <Notice kind="info">
            Found saves for {folders.length} player profiles. Each card says which profile it belongs to.
          </Notice>
        )}
        {anyFileTimeOnly && (
          <Notice kind="warn">Some saves have no save time inside them, so their file time is shown instead.</Notice>
        )}
      </section>

      <section className="stack">
        {slots.map((s) => (
          <SlotCard key={s.key} slot={s} newest={s === newest} now={now} profile={folderLabel(s, multi)} onOpen={() => {
            openSlot(s)
            onOpen()
          }} />
        ))}
      </section>

      <section className="stack">
        <div className="row-between">
          <h3>Wrong folder?</h3>
          <button type="button" className="btn btn-s" onClick={onOpenGuide}>
            Find my save folder
          </button>
        </div>
        <SaveOpener compact onLoaded={() => window.scrollTo({ top: 0 })} />
      </section>
    </div>
  )
}

function SlotCard({ slot, newest, now, profile, onOpen }: { slot: LoadedSlot; newest: boolean; now: number; profile: string | null; onOpen: () => void }) {
  if (slot.error) {
    return (
      <div className="card card-tight row" style={{ opacity: 0.8 }}>
        <Icon name="warn" />
        <div>
          <strong>Slot {slot.entry.id || '(file)'}</strong> <span className="muted">· {slot.error}</span>
        </div>
      </div>
    )
  }
  const c = slot.caption
  const st = slot.stats!
  const hearts = st.maxHearts / 4
  const wheels = st.stamina / 1000
  const kind = c?.isAuto === false ? 'Manual save' : c?.isAuto ? 'Autosave' : null
  return (
    <button
      type="button"
      onClick={onOpen}
      className="card"
      aria-label={`Edit ${kind ?? 'save'} from ${formatRelative(slot.when, now)} at ${c?.location ?? 'unknown place'}`}
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 220px) 1fr auto',
        gap: 'var(--s5)',
        alignItems: 'center',
        textAlign: 'left',
        cursor: 'pointer',
        color: 'inherit',
        font: 'inherit',
        borderColor: newest ? 'var(--accent)' : undefined,
        padding: 'var(--s4)',
      }}
    >
      <div style={{ aspectRatio: '16 / 9', borderRadius: 'var(--radius-m)', overflow: 'hidden', background: 'var(--bg-deep)', display: 'grid', placeItems: 'center' }}>
        {slot.thumbUrl ? (
          <img src={slot.thumbUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <span className="faint small">No picture</span>
        )}
      </div>
      <div className="stack-s" style={{ minWidth: 0 }}>
        <div className="row">
          {newest && <span className="badge badge-accent">Newest</span>}
          {kind && <span className="badge">{kind}</span>}
          {c?.masterMode && <span className="badge badge-warn">Master Mode</span>}
          {c?.gameClear && <span className="badge badge-done">Ganon defeated</span>}
          {slot.entry.id && <span className="faint small">Slot folder {slot.entry.id}</span>}
          {profile && <span className="faint small">· {profile}</span>}
        </div>
        <div>
          <span style={{ fontSize: 22, fontFamily: 'var(--font-display)', fontWeight: 600 }}>{formatRelative(slot.when, now)}</span>
          <span className="muted"> · {formatDateTime(slot.when)}</span>
        </div>
        <div className="muted">
          <Icon name="pin" size={15} /> {c ? c.location : 'Unknown place'}
          {c && c.district && c.district !== c.location ? <span className="faint"> · {c.district}</span> : null}
        </div>
        <div className="row small muted" style={{ gap: 'var(--s4)' }}>
          <span>
            <Icon name="clock" size={14} /> {formatPlayTime(st.playTimeSec)} played
          </span>
          <span>
            <Icon name="heart" size={14} /> {Number.isInteger(hearts) ? hearts : hearts.toFixed(2)} hearts
          </span>
          <span>
            <Icon name="wheel" size={14} /> {wheels.toFixed(1)} stamina wheels
          </span>
          <span>
            <Icon name="rupee" size={14} /> {st.rupees.toLocaleString()} rupees
          </span>
          <span>{st.beasts}/4 Divine Beasts</span>
          <span>{st.shrines} shrines</span>
          <span>{st.koroks} Koroks</span>
        </div>
        {st.editable === 'untested' && <span className="small" style={{ color: 'var(--warn)' }}>Game version {st.version}: editing works but is less tested.</span>}
      </div>
      <span className="btn btn-primary" aria-hidden="true">
        Edit
      </span>
    </button>
  )
}
