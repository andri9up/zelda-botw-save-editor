import { useCallback, useId, useMemo, useState } from 'react'
import type { TabProps } from './types'
import { Modal, Notice, NumberField, Tabs } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { countByType, maxDurability, readPouch, type PouchItem } from '../lib/save/inventory'
import { POUCH_CAPS, POUCH_LABELS, POUCH_TYPES, itemsForType, resolveItem, type PouchType } from '../lib/data/items'
import { ItemRow } from './inventory/ItemRow'
import { AddItemDialog, addToPouch } from './inventory/AddItemDialog'
import {
  ConfirmDialog,
  EMPTY_TEXT,
  PROTECTED,
  SINGULAR,
  SLOT_FLAGS,
  UNLOCKED_MAX,
  UnlockLimitsContext,
  editPouch,
  isStackable,
  matches,
  maxCount,
} from './inventory/shared'

const UNLOCK_KEY = 'botw-editor-unlock-limits'

type Dialog = { kind: 'add' } | { kind: 'fill' } | { kind: 'remove'; index: number; item: PouchItem } | null

export function InventoryTab({ gd, edit }: TabProps) {
  const searchId = useId()
  const [type, setType] = useState<PouchType>('sword')
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = useCallback(() => setDialog(null), [])
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return localStorage.getItem(UNLOCK_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggleUnlocked = (on: boolean) => {
    setUnlocked(on)
    try {
      localStorage.setItem(UNLOCK_KEY, on ? '1' : '0')
    } catch {
      /* private mode */
    }
  }

  const items = useMemo(() => readPouch(gd).items, [gd])
  const counts = countByType(items)
  const label = POUCH_LABELS[type]
  const lower = label.toLowerCase()
  const slotFlag = SLOT_FLAGS[type]
  const slots = slotFlag && gd.has(slotFlag) ? gd.getS32(slotFlag) : undefined

  const inSection = useMemo(
    () => items.map((item, index) => ({ item, index })).filter((x) => x.item.type === type),
    [items, type],
  )
  const rows = inSection.filter((x) => matches(query, resolveItem(x.item.actor).name, x.item.actor))

  const remove = useCallback(
    (index: number, item: PouchItem) => {
      const bonus = (item.mod?.flag ?? 0) !== 0
      if (PROTECTED[item.actor] || bonus) return setDialog({ kind: 'remove', index, item })
      doRemove(edit, index, item)
    },
    [edit],
  )

  const repairable = inSection.filter(({ item }) => {
    const max = maxDurability(item)
    return resolveItem(item.actor).known && max !== undefined && item.value < max * 100
  })
  const maxable = inSection.filter(
    ({ item }) => resolveItem(item.actor).known && isStackable(item.actor) && item.value < maxCount(item.actor),
  )
  const held = new Set(items.map((it) => it.actor))
  const missingMaterials = type === 'material' ? itemsForType('material').filter((c) => !held.has(c.actor)) : []
  const free = POUCH_CAPS[type] - counts[type]

  return (
    <div className="stack">
      <Tabs
        label="Inventory sections"
        value={type}
        onChange={(t) => {
          setType(t)
          setQuery('')
        }}
        tabs={POUCH_TYPES.map((t) => ({
          id: t,
          label: (
            <>
              {POUCH_LABELS[t]}
              <span className="badge num">
                {counts[t]}/{POUCH_CAPS[t]}
              </span>
            </>
          ),
        }))}
      />

      <div className="row-between" style={{ alignItems: 'flex-end' }}>
        <div className="stack-s">
          <h3>{label}</h3>
          <p className="muted small num">
            {counts[type]} of {POUCH_CAPS[type]} slots used
            {slots !== undefined && ` · ${slots} slots unlocked`}
          </p>
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ width: 240 }}>
            <label className="field-label" htmlFor={searchId}>
              Search {lower}
            </label>
            <input
              id={searchId}
              className="input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'add' })}>
            <Icon name="plus" size={16} />
            Add {SINGULAR[type]}
          </button>
        </div>
      </div>

      {slots !== undefined && counts[type] > slots && (
        <Notice kind="warn">
          You carry {counts[type]} {lower} but only {slots} slots are unlocked. The game never allows this on its own and may
          behave oddly. Raise the slot count on the Player tab, or remove {counts[type] - slots}.
        </Notice>
      )}

      {(type === 'sword' || type === 'bow' || type === 'shield' || type === 'arrow' || type === 'material') && (
        <div className="row">
          {(type === 'sword' || type === 'bow' || type === 'shield') && (
            <button
              type="button"
              className="btn btn-s"
              disabled={!repairable.length}
              onClick={() =>
                editPouch(edit, `Repaired all ${lower}`, (p) => {
                  for (const it of p.items) {
                    const max = maxDurability(it)
                    if (it.type === type && resolveItem(it.actor).known && max !== undefined && it.value < max * 100) it.value = max * 100
                  }
                })
              }
            >
              Repair all {lower}
              {repairable.length > 0 && <span className="faint">({repairable.length})</span>}
            </button>
          )}
          {(type === 'arrow' || type === 'material') && (
            <button
              type="button"
              className="btn btn-s"
              disabled={!maxable.length}
              onClick={() =>
                editPouch(edit, `Set all ${lower} to 999`, (p) => {
                  for (const it of p.items) {
                    if (it.type === type && resolveItem(it.actor).known && isStackable(it.actor)) it.value = Math.max(it.value, maxCount(it.actor))
                  }
                })
              }
            >
              Set all {lower} to 999
            </button>
          )}
          {type === 'material' && (
            <button
              type="button"
              className="btn btn-s"
              disabled={!missingMaterials.length || free <= 0}
              onClick={() => setDialog({ kind: 'fill' })}
            >
              Add every missing material
            </button>
          )}
        </div>
      )}

      {(type === 'sword' || type === 'bow' || type === 'shield') && (
        <div className="stack-s">
          <label className="check">
            <input type="checkbox" checked={unlocked} onChange={(e) => toggleUnlocked(e.target.checked)} />
            <span>
              <strong>Unlock limits</strong>{' '}
              <span className="muted small">
                Durability and bonus values up to {UNLOCKED_MAX.toLocaleString()}, like other BotW save editors allow.
              </span>
            </span>
          </label>
          {unlocked && (
            <Notice kind="warn">
              Above the normal maximum is beyond what the game itself gives. Saves with such weapons load fine (yours already has one), but keep your backup and
              expect odd behaviour, for example repairs or Durability Up bonuses resetting the value.
            </Notice>
          )}
        </div>
      )}

      {inSection.length === 0 ? (
        <div className="empty">{EMPTY_TEXT[type]}</div>
      ) : rows.length === 0 ? (
        <div className="empty">
          No {lower} match “{query}”.{' '}
          <button type="button" className="btn btn-s" onClick={() => setQuery('')}>
            Clear search
          </button>
        </div>
      ) : (
        <UnlockLimitsContext.Provider value={unlocked}>
          <div className="list">
            {rows.map(({ item, index }) => (
              <ItemRow key={`${index}:${resolveItem(item.actor).base?.actor ?? item.actor}`} item={item} index={index} edit={edit} onRemove={remove} />
            ))}
          </div>
        </UnlockLimitsContext.Provider>
      )}

      {dialog?.kind === 'add' && <AddItemDialog type={type} gd={gd} edit={edit} onClose={close} />}
      {dialog?.kind === 'fill' && (
        <FillMaterialsDialog
          missing={missingMaterials.map((c) => c.actor)}
          free={free}
          onConfirm={(n) => {
            const fit = missingMaterials.slice(0, free)
            if (
              editPouch(edit, `Added ${fit.length} missing materials (${n} each)`, (p) => {
                for (const c of fit) addToPouch(p.items, c.actor, n)
              })
            )
              close()
          }}
          onClose={close}
        />
      )}
      {dialog?.kind === 'remove' && (
        <RemoveDialog
          item={dialog.item}
          onConfirm={() => {
            if (doRemove(edit, dialog.index, dialog.item)) close()
          }}
          onClose={close}
        />
      )}
    </div>
  )
}

function doRemove(edit: TabProps['edit'], index: number, item: PouchItem): boolean {
  const name = resolveItem(item.actor).name
  return editPouch(edit, `Removed ${name}`, (p) => {
    const it = p.items[index]
    if (!it || it.actor !== item.actor) throw new Error('The inventory changed while editing. Please try again.')
    p.items.splice(index, 1)
  })
}

function RemoveDialog({ item, onConfirm, onClose }: { item: PouchItem; onConfirm: () => void; onClose: () => void }) {
  const name = resolveItem(item.actor).name
  const story = PROTECTED[item.actor]
  if (story) {
    return (
      <ConfirmDialog title={`Remove the ${name}?`} confirmLabel={`Remove ${name} anyway`} danger onConfirm={onConfirm} onClose={onClose}>
        <strong>This can break your save.</strong> {story} Only continue if you know you can undo it.
      </ConfirmDialog>
    )
  }
  return (
    <ConfirmDialog title={`Remove ${name}?`} confirmLabel={`Remove ${name}`} onConfirm={onConfirm} onClose={onClose}>
      This {SINGULAR[item.type]} has a bonus. Weapons with bonuses are hard to find again. You can undo this before saving.
    </ConfirmDialog>
  )
}

function FillMaterialsDialog({
  missing,
  free,
  onConfirm,
  onClose,
}: {
  missing: string[]
  free: number
  onConfirm: (count: number) => void
  onClose: () => void
}) {
  const [count, setCount] = useState(10)
  const fit = Math.min(missing.length, free)
  return (
    <Modal title="Add every missing material" onClose={onClose}>
      <div className="stack">
        <p className="muted">
          Adds {fit} material{fit === 1 ? '' : 's'} you do not have yet.
          {fit < missing.length && ` Only ${fit} of ${missing.length} fit in the free slots.`}
        </p>
        <div style={{ width: 200 }}>
          <NumberField label="How many of each" value={count} min={1} max={999} onChange={setCount} />
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={fit === 0} onClick={() => onConfirm(count)}>
            Add {fit} materials
          </button>
        </div>
      </div>
    </Modal>
  )
}
