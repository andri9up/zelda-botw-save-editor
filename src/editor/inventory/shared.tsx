import { createContext, useEffect, useId, useState, type ReactNode } from 'react'
import { Modal, Notice } from '../../ui/controls'
import { readPouch, writePouch, YELLOW_BIT, type Pouch, type PouchItem } from '../../lib/save/inventory'
import { resolveItem, type PouchType } from '../../lib/data/items'
import type { TabProps } from '../types'

export type Edit = TabProps['edit']

/** Reads the pouch fresh from the copy `edit` hands us, mutates it, writes it back. */
export function editPouch(edit: Edit, label: string, fn: (p: Pouch) => void): boolean {
  return edit(label, (gd) => {
    const p = readPouch(gd)
    fn(p)
    writePouch(gd, p)
  })
}

/** Edits one item, re-finding it by position and checking it is still the same actor. */
export function editItem(edit: Edit, label: string, index: number, actor: string, fn: (it: PouchItem) => void): boolean {
  return editPouch(edit, label, (p) => {
    const it = p.items[index]
    if (!it || it.actor !== actor) throw new Error('The inventory changed while editing. Please try again.')
    fn(it)
  })
}

export const SINGULAR: Record<PouchType, string> = {
  sword: 'weapon',
  bow: 'bow',
  arrow: 'arrow',
  shield: 'shield',
  armor: 'armor piece',
  material: 'material',
  food: 'dish',
  key: 'key item',
}

export const EMPTY_TEXT: Record<PouchType, string> = {
  sword: 'No weapons. Pick one up in game or add one here.',
  bow: 'No bows. Pick one up in game or add one here.',
  arrow: 'No arrows. Add a stack here.',
  shield: 'No shields. Pick one up in game or add one here.',
  armor: 'No armor. Buy some in game or add a piece here.',
  material: 'No materials. Gather some in game or add them here.',
  food: 'No food. Cook something in game or add a dish here.',
  key: 'No key items yet. They appear as you play through the story.',
}

export const SLOT_FLAGS: Partial<Record<PouchType, string>> = {
  sword: 'WeaponPorchStockNum',
  bow: 'BowPorchStockNum',
  shield: 'ShieldPorchStockNum',
}

export const MASTER_SWORD = 'Weapon_Sword_070'
/** Items the story depends on. Removing them can break the save. */
export const PROTECTED: Record<string, string> = {
  Obj_DRStone_Get: 'Without the Sheikah Slate you cannot use runes, the map, or warp. The game may not give it back.',
  PlayerStole2: 'Without the Paraglider you cannot leave the Great Plateau or glide. The game will not give it back.',
}

export function itemName(actor: string): string {
  return resolveItem(actor).name
}

export function isStackable(actor: string): boolean {
  return resolveItem(actor).catalog?.stackable === true
}

export function maxCount(actor: string): number {
  return actor === 'Obj_DungeonClearSeal' ? 124 : 999
}

export function isYellow(flag: number): boolean {
  return (flag & YELLOW_BIT) !== 0
}

/** Case-insensitive match where every word of the query must appear in the name (or actor). */
export function matches(query: string, ...fields: string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = fields.join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function parseDuration(text: string): number | null {
  const t = text.trim()
  const mmss = /^(\d{1,3}):(\d{1,2})$/.exec(t)
  if (mmss) {
    const sec = Number(mmss[2])
    if (sec > 59) return null
    return Number(mmss[1]) * 60 + sec
  }
  if (/^\d+$/.test(t)) return Number(t)
  return null
}

export function formatHearts(quarters: number): string {
  const h = quarters / 4
  return `${Number.isInteger(h) ? h : h.toFixed(2).replace(/0$/, '')} ${h === 1 ? 'heart' : 'hearts'}`
}

/** Text input for values the game stores ×1000 (shown as a multiplier, e.g. 1527 → ×1.527). */
/**
 * "Unlock limits" mode (off by default): weapon durability and bonus values may go up to what the
 * save format holds (65,535), like other BotW editors allow. Normal mode keeps game-like limits.
 */
export const UnlockLimitsContext = createContext(false)
export const UNLOCKED_MAX = 65535

export function MultiplierField({ label, value, onChange, max = 10 }: { label: string; value: number; onChange: (v: number) => void; max?: number }) {
  const id = useId()
  const show = (v: number) => String(v / 1000)
  const [text, setText] = useState(show(value))
  const [bad, setBad] = useState(false)
  useEffect(() => setText(show(value)), [value])
  const commit = (raw: string) => {
    const n = Number(raw.replace(/[×x\s]/gi, '').replace(',', '.'))
    if (!Number.isFinite(n) || n < 0.1 || n > max) {
      setBad(true)
      return
    }
    setBad(false)
    const v = Math.round(n * 1000)
    setText(show(v))
    if (v !== value) onChange(v)
  }
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input num"
        inputMode="decimal"
        value={text}
        aria-invalid={bad || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
      />
      <span className="field-hint" id={`${id}-hint`}>
        {bad ? `Enter a number between 0.1 and ${max}` : `×${value / 1000}`}
      </span>
    </div>
  )
}

/** mm:ss text input for food effect durations. */
export function DurationField({ label, seconds, onChange, max = 1800 }: { label: string; seconds: number; onChange: (s: number) => void; max?: number }) {
  const id = useId()
  const [text, setText] = useState(formatDuration(seconds))
  const [bad, setBad] = useState(false)
  useEffect(() => setText(formatDuration(seconds)), [seconds])
  const commit = (raw: string) => {
    const s = parseDuration(raw)
    if (s === null || s > max) {
      setBad(true)
      return
    }
    setBad(false)
    setText(formatDuration(s))
    if (s !== Math.round(seconds)) onChange(s)
  }
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input num"
        value={text}
        aria-invalid={bad || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
      />
      <span className="field-hint" id={`${id}-hint`}>
        {bad ? `Use minutes:seconds, up to ${formatDuration(max)}` : 'minutes:seconds'}
      </span>
    </div>
  )
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string
  children: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">
        {danger ? <Notice kind="danger">{children}</Notice> : <div className="muted">{children}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={danger ? 'btn btn-danger' : 'btn btn-primary'} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  )
}
