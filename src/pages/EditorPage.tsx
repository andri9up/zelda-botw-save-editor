import { useCallback, useMemo, useState } from 'react'
import { finishedStamped } from '../lib/save/completion'
import { useSession } from '../state/session'
import type { Prefs } from '../state/prefs'
import { Tabs, Notice } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { formatDateTime, formatRelative } from '../lib/save/slot'
import { PlayerTab } from '../editor/PlayerTab'
import { InventoryTab } from '../editor/InventoryTab'
import { HorsesTab } from '../editor/HorsesTab'
import { TrackerTab } from '../editor/TrackerTab'
import { StampsTab } from '../editor/StampsTab'
import { SaveFlow } from './SaveFlow'

type TabId = 'player' | 'inventory' | 'horses' | 'tracker' | 'stamps'

const TABS: { id: TabId; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'player', label: 'Link & runes', icon: 'heart' },
  { id: 'inventory', label: 'Inventory', icon: 'bag' },
  { id: 'horses', label: 'Horses', icon: 'horse' },
  { id: 'tracker', label: '100% tracker', icon: 'list' },
  { id: 'stamps', label: 'Map stamps', icon: 'map' },
]

export function EditorPage({ prefs, setPrefs, onBack }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; onBack: () => void }) {
  const { session, edit, undo, redo, toast } = useSession()
  const [tab, setTab] = useState<TabId>('player')
  const [saving, setSaving] = useState(false)
  const closeSave = useCallback(() => setSaving(false), [])
  const gdForBadge = session?.gd
  const doneStamps = useMemo(() => (gdForBadge ? finishedStamped(gdForBadge).length : 0), [gdForBadge])
  if (!session) return null
  const { slot, gd, changes } = session
  const c = slot.caption
  const props = { gd, edit, slot, toast }

  return (
    <>
      <div className="page stack">
        <div className="row-between">
          <div className="row" style={{ gap: 'var(--s4)' }}>
            <button type="button" className="btn btn-ghost icon-btn" aria-label="Back to my saves" onClick={onBack}>
              <Icon name="back" />
            </button>
            {slot.thumbUrl && <img src={slot.thumbUrl} alt="" width={96} height={54} style={{ borderRadius: 'var(--radius-s)', objectFit: 'cover' }} />}
            <div>
              <h2>
                {c?.isAuto === false ? 'Manual save' : c?.isAuto ? 'Autosave' : 'Save'}
                {slot.entry.id ? ` · slot ${slot.entry.id}` : ''}
              </h2>
              <span className="muted small">
                {formatRelative(slot.when)} · {formatDateTime(slot.when)}
                {c ? ` · ${c.location}` : ''}
              </span>
            </div>
          </div>
        </div>

        {!gd.version.verified && (
          <Notice kind="warn">
            This save is from game version {gd.version.label}. The editor was tested on version 1.8/1.9 saves. Editing should work, but keep the backup
            you get when saving.
          </Notice>
        )}

        <Tabs
          label="Editor sections"
          value={tab}
          onChange={setTab}
          tabs={TABS.map((t) => ({
            id: t.id,
            label: (
              <>
                <Icon name={t.icon} size={16} /> {t.label}
                {t.id === 'stamps' && doneStamps > 0 && (
                  <span className="badge badge-done" title="Stamped places you have already finished">
                    {doneStamps} done
                  </span>
                )}
              </>
            ),
          }))}
        />

        <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label} style={{ paddingTop: 'var(--s3)' }}>
          {tab === 'player' && <PlayerTab {...props} />}
          {tab === 'inventory' && <InventoryTab {...props} />}
          {tab === 'horses' && <HorsesTab {...props} />}
          {tab === 'tracker' && <TrackerTab {...props} />}
          {tab === 'stamps' && <StampsTab {...props} />}
        </div>
      </div>

      <div className="savebar">
        <div className="savebar-inner">
          <div style={{ flex: 1, minWidth: 200 }}>
            {session.needsReload ? (
              <span style={{ color: 'var(--warn)' }}>You put the file back by hand. Open the save folder again (My saves) before saving more changes.</span>
            ) : session.dirty ? (
              <>
                <strong>
                  {changes.length} unsaved change{changes.length === 1 ? '' : 's'}
                </strong>
                <span className="muted small"> · last: {changes[changes.length - 1]}</span>
              </>
            ) : session.savedOnce ? (
              <span className="muted">All changes saved.</span>
            ) : (
              <span className="muted">No changes yet. Edits stay in this page until you save.</span>
            )}
          </div>
          <button type="button" className="btn btn-ghost" disabled={!session.history.length} onClick={undo} title="Undo (⌘Z / Ctrl+Z)">
            <Icon name="undo" /> Undo
          </button>
          <button type="button" className="btn btn-ghost" disabled={!session.future.length} onClick={redo} title="Redo (⇧⌘Z / Ctrl+Shift+Z)">
            <Icon name="redo" /> Redo
          </button>
          <button
            type="button"
            className={`btn btn-primary${session.dirty && !session.needsReload ? ' btn-glow' : ''}`}
            disabled={!session.dirty || session.needsReload}
            onClick={() => setSaving(true)}
          >
            <Icon name="download" /> Save changes
          </button>
        </div>
      </div>

      {saving && <SaveFlow prefs={prefs} setPrefs={setPrefs} onClose={closeSave} />}
    </>
  )
}
