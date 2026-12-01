import { useId, useMemo, useState } from 'react'
import { Modal, Notice, NumberField } from '../../ui/controls'
import { Icon } from '../../ui/Icon'
import { ItemIcon } from '../../ui/ItemIcon'
import { StatLine } from '../../ui/StatLine'
import { catalogStats, setPieces } from '../../lib/data/itemStats'
import { countByType, newPouchItem, readPouch, type PouchItem } from '../../lib/save/inventory'
import { POUCH_CAPS, POUCH_LABELS, itemsForType, resolveItem, type CatalogItem, type PouchType } from '../../lib/data/items'
import type { GameData } from '../../lib/save/gamedata'
import { MASTER_SWORD, SINGULAR, SLOT_FLAGS, editPouch, matches, maxCount, type Edit } from './shared'

const DLC_NAME: Record<1 | 2, string> = { 1: 'DLC: Master Trials', 2: "DLC: Champions' Ballad" }

/** Key items without stacking, armor and the Master Sword can only be held once. */
function isUnique(c: CatalogItem, type: PouchType): boolean {
  if (c.stackable) return false
  return type === 'armor' || type === 'key' || c.actor === MASTER_SWORD
}

/** Base actor for armor of any upgrade level, otherwise the actor itself. */
function baseActor(actor: string): string {
  return resolveItem(actor).base?.actor ?? actor
}

export function addToPouch(items: PouchItem[], actor: string, count: number): number {
  const c = resolveItem(actor).catalog
  if (c?.stackable) {
    const existing = items.find((it) => it.actor === actor)
    if (existing) {
      const before = existing.value
      existing.value = Math.min(maxCount(actor), before + count)
      return existing.value - before
    }
    const it = newPouchItem(actor, count)
    it.value = Math.min(maxCount(actor), Math.max(1, count))
    if (it.type === 'food') it.cook = { recover: [0, 0], effect: [-1, 0], extra: [0, 0], materials: ['', '', '', '', ''] }
    items.push(it)
    return it.value
  }
  items.push(newPouchItem(actor, 1))
  return 1
}

export function AddItemDialog({ type, gd, edit, onClose }: { type: PouchType; gd: GameData; edit: Edit; onClose: () => void }) {
  const searchId = useId()
  const [query, setQuery] = useState('')
  const [count, setCount] = useState(type === 'arrow' ? 20 : 5)
  const [status, setStatus] = useState('')
  const items = useMemo(() => readPouch(gd).items, [gd])
  const used = countByType(items)[type]
  const cap = POUCH_CAPS[type]
  const full = used >= cap
  const slotFlag = SLOT_FLAGS[type]
  const slots = slotFlag && gd.has(slotFlag) ? gd.getS32(slotFlag) : undefined
  const stackCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const it of items) m.set(it.actor, (m.get(it.actor) ?? 0) + it.value)
    return m
  }, [items])
  const heldBases = useMemo(() => new Set(items.map((it) => baseActor(it.actor))), [items])
  const catalog = useMemo(() => itemsForType(type).slice().sort((a, b) => a.name.localeCompare(b.name)), [type])
  const shown = catalog.filter((c) => matches(query, c.name, c.actor))
  const anyStackable = catalog.some((c) => c.stackable)
  const label = POUCH_LABELS[type]

  const add = (c: CatalogItem) => {
    const n = c.stackable ? count : 1
    const have = items.find((it) => it.actor === c.actor)?.value
    const willAdd = c.stackable && have !== undefined ? Math.min(maxCount(c.actor), have + n) - have : n
    const text = c.stackable ? `Added ${willAdd} ${c.name}` : `Added ${c.name}`
    if (editPouch(edit, text, (p) => void addToPouch(p.items, c.actor, n))) setStatus(`${text}.`)
  }

  return (
    <Modal title={`Add ${label.toLowerCase()}`} onClose={onClose} wide>
      <div className="stack">
        <p className="muted small">
          {used} of {cap} {label.toLowerCase()} slots used.
          {slots !== undefined && ` ${slots} unlocked in your save.`}
        </p>
        {full && (
          <Notice kind="warn">
            {label} are full ({used}/{cap}). Remove a {SINGULAR[type]} first.
            {anyStackable && ' You can still add more to stacks you already have.'}
          </Notice>
        )}
        {!full && slots !== undefined && used >= slots && (
          <Notice kind="warn">
            You already use all {slots} unlocked {label.toLowerCase()} slots. You can add up to {cap}, but the game never
            lets you carry more than your unlocked slots. Raise the slot count on the Player tab to stay safe.
          </Notice>
        )}
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ flex: '1 1 260px' }}>
            <label className="field-label" htmlFor={searchId}>
              Search by name
            </label>
            <input
              id={searchId}
              className="input"
              type="search"
              value={query}
              placeholder={`For example: ${catalog[0]?.name ?? ''}`}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {anyStackable && (
            <div style={{ width: 180 }}>
              <NumberField label="How many to add" value={count} min={1} max={999} onChange={setCount} />
            </div>
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {status}
        </p>
        {status && <p className="small muted" aria-hidden="true">{status}</p>}
        <div className="list" style={{ maxHeight: 'min(520px, 55vh)', overflowY: 'auto' }}>
          {shown.length === 0 && <div className="empty">No {label.toLowerCase()} match “{query}”. Try a shorter word.</div>}
          {shown.map((c) => {
            const have = stackCounts.get(c.actor)
            let reason = ''
            if (c.stackable) {
              if (have !== undefined && have >= maxCount(c.actor)) reason = `Already at ${maxCount(c.actor)}`
              else if (have === undefined && full) reason = `${label} are full`
            } else if (isUnique(c, type) && heldBases.has(c.actor)) reason = 'Already in your inventory'
            else if (full) reason = `${label} are full`
            const stats = catalogStats(c)
            const pieces = setPieces(c)
            return (
              <div key={c.actor} className="list-row" style={{ alignItems: 'flex-start' }}>
                <div className="item-head" style={{ flex: 1 }}>
                  <ItemIcon actor={c.actor} size={48} />
                  <div className="stack-s" style={{ gap: 2, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{c.name}</div>
                    <StatLine parts={stats} />
                    {c.desc && <p className="item-desc" style={{ margin: 0 }}>{c.desc}</p>}
                    {pieces.length > 0 && <div className="item-desc">Same set: {pieces.join(', ')}</div>}
                    {(c.dlc || (have !== undefined && c.stackable) || reason) && (
                      <div className="row" style={{ gap: 'var(--s2)' }}>
                        {c.dlc && <span className="badge">{DLC_NAME[c.dlc]}</span>}
                        {have !== undefined && c.stackable && <span className="faint small">You have {have}</span>}
                        {reason && <span className="faint small">{reason}</span>}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-s"
                  style={{ flex: 'none', marginTop: 'var(--s1)' }}
                  disabled={!!reason}
                  aria-label={c.stackable ? `Add ${count} ${c.name}` : `Add ${c.name}`}
                  onClick={() => add(c)}
                >
                  <Icon name="plus" size={15} />
                  {c.stackable ? `Add ${count}` : 'Add'}
                </button>
              </div>
            )
          })}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  )
}
