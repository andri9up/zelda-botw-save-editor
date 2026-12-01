import { memo, useContext, useId } from 'react'
import { NumberField } from '../../ui/controls'
import { Icon } from '../../ui/Icon'
import {
  COOK_EFFECTS,
  DYE_COLOURS,
  MODIFIERS,
  YELLOW_BIT,
  maxDurability,
  modifierInfo,
  type PouchItem,
} from '../../lib/save/inventory'
import { resolveItem } from '../../lib/data/items'
import { rowStats } from '../../lib/data/itemStats'
import { ItemIcon } from '../../ui/ItemIcon'
import { StatLine } from '../../ui/StatLine'
import {
  DurationField,
  MASTER_SWORD,
  MultiplierField,
  UNLOCKED_MAX,
  UnlockLimitsContext,
  editItem,
  formatDuration,
  formatHearts,
  isStackable,
  isYellow,
  maxCount,
  type Edit,
} from './shared'

interface RowProps {
  item: PouchItem
  index: number
  edit: Edit
  onRemove: (index: number, item: PouchItem) => void
}

const W = { width: 168 }

export const ItemRow = memo(function ItemRow({ item, index, edit, onRemove }: RowProps) {
  const nameId = useId()
  const r = resolveItem(item.actor)
  const name = r.base?.name ?? r.name
  const displayName = r.name
  const stats = rowStats(item)
  const change = (label: string, fn: (it: PouchItem) => void) => editItem(edit, label, index, item.actor, fn)

  let controls: React.ReactNode = null
  if (r.known) {
    switch (item.type) {
      case 'sword':
      case 'bow':
      case 'shield':
        controls = <WeaponControls item={item} name={name} change={change} />
        break
      case 'armor':
        controls = <ArmorControls item={item} name={name} change={change} />
        break
      case 'food':
        controls = isStackable(item.actor) ? (
          <CountControl item={item} name={name} change={change} />
        ) : (
          <FoodControls item={item} name={name} change={change} />
        )
        break
      case 'key':
        controls = isStackable(item.actor) ? <CountControl item={item} name={name} change={change} /> : null
        break
      default:
        controls = <CountControl item={item} name={name} change={change} />
    }
  }

  return (
    <div className="list-row" role="group" aria-labelledby={nameId} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div className="item-head" style={{ flex: '1 1 240px', paddingTop: 'var(--s1)' }}>
        <ItemIcon actor={item.actor} size={40} />
        <div style={{ minWidth: 0 }}>
          <div id={nameId} style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
            {displayName}
          </div>
          <StatLine parts={stats} />
          <div className="row" style={{ gap: 'var(--s2)', marginTop: 'var(--s1)' }}>
            {item.equipped && <span className="badge">{item.type === 'key' ? 'Active' : 'Equipped'}</span>}
            {!r.known && <span className="badge badge-warn">Unknown item</span>}
            {r.catalog?.dlc && <span className="badge">DLC {r.catalog.dlc}</span>}
            {!r.known && <span className="faint small">Not in the item list. Left as it is.</span>}
          </div>
        </div>
      </div>
      {controls && (
        <div className="row" style={{ flex: '3 1 520px', alignItems: 'flex-start', gap: 'var(--s4)' }}>
          {controls}
        </div>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-s"
        style={{ marginTop: 'var(--s1)' }}
        aria-label={`Remove ${displayName}`}
        onClick={() => onRemove(index, item)}
      >
        <Icon name="trash" size={15} />
        Remove
      </button>
    </div>
  )
})

type Change = (label: string, fn: (it: PouchItem) => void) => boolean
interface ControlProps {
  item: PouchItem
  name: string
  change: Change
}

function CountControl({ item, name, change }: ControlProps) {
  const max = maxCount(item.actor)
  return (
    <div style={W}>
      <NumberField
        label="Count"
        value={item.value}
        min={Math.min(1, item.value)}
        max={Math.max(max, item.value)}
        hint={`Up to ${max}`}
        onChange={(v) => change(`Set ${name} count to ${v}`, (it) => void (it.value = v))}
      />
    </div>
  )
}

function bonusDefault(unit: string): number {
  switch (unit) {
    case 'x1000':
      return 1500
    case 'arrows':
      return 5
    case 'none':
      return 0
    default:
      return 10
  }
}

const MULTIPLIER_LABEL: Record<number, string> = { 0x008: 'Throw distance', 0x040: 'Draw speed', 0x080: 'Surf speed' }
const PLUS_LABEL: Record<string, string> = { attack: 'Extra attack', durability: 'Extra durability', guard: 'Extra guard' }

function WeaponControls({ item, name, change }: ControlProps) {
  const unlocked = useContext(UnlockLimitsContext)
  const max = maxDurability(item)
  const cur = Math.round(item.value / 100)
  const minDur = Math.min(item.actor === MASTER_SWORD ? 0 : 1, cur)
  const over = max !== undefined && cur > max
  const flag = item.mod?.flag ?? 0
  const bits = flag & 0x7fffffff
  const info = modifierInfo(flag)
  const options = MODIFIERS.filter((m) => m.for.includes(item.type))
  const bonusValue = item.mod?.value ?? 0
  const setBonusValue = (v: number, shown: string) =>
    change(`Set ${name} ${info!.label} bonus to ${shown}`, (it) => {
      it.mod = { flag: it.mod?.flag ?? flag, value: v }
    })

  return (
    <>
      <div style={W}>
        <NumberField
          label="Durability"
          value={cur}
          min={minDur}
          max={unlocked ? UNLOCKED_MAX : Math.max(max ?? UNLOCKED_MAX, cur)}
          suffix={max !== undefined ? `Full is ${max}` : undefined}
          hint={over ? 'Above the normal maximum' : item.actor === MASTER_SWORD && cur === 0 ? 'Recharging' : undefined}
          onChange={(v) => change(`Set ${name} durability to ${v}`, (it) => void (it.value = v * 100))}
        />
      </div>
      <button
        type="button"
        className="btn btn-s"
        style={{ marginTop: 26 }}
        aria-label={`Repair ${name}`}
        disabled={max === undefined || item.value >= max * 100}
        onClick={() => change(`Repaired ${name}`, (it) => void (it.value = max! * 100))}
      >
        Repair
      </button>
      {unlocked && (
        <button
          type="button"
          className="btn btn-s"
          style={{ marginTop: 26 }}
          aria-label={`Set ${name} durability to ${UNLOCKED_MAX.toLocaleString()}`}
          disabled={cur >= UNLOCKED_MAX}
          onClick={() => change(`Set ${name} durability to ${UNLOCKED_MAX.toLocaleString()}`, (it) => void (it.value = UNLOCKED_MAX * 100))}
        >
          Max {UNLOCKED_MAX.toLocaleString()}
        </button>
      )}
      <BonusSelect
        bits={bits}
        options={options}
        onChange={(newBits) => {
          if (newBits === 0) return change(`Removed bonus from ${name}`, (it) => void (it.mod = { flag: 0, value: 0 }))
          const m = MODIFIERS.find((x) => x.bit === newBits)!
          change(`Gave ${name} the ${m.label} bonus`, (it) => {
            const yellow = (it.mod?.flag ?? 0) & YELLOW_BIT
            it.mod = { flag: (newBits | yellow) >>> 0, value: bonusDefault(m.unit) }
          })
        }}
      />
      {info && info.unit !== 'none' && (
        <div style={W}>
          {info.unit === 'x1000' ? (
            <MultiplierField
              label={MULTIPLIER_LABEL[info.bit] ?? 'Multiplier'}
              value={bonusValue}
              max={unlocked ? UNLOCKED_MAX / 1000 : 10}
              onChange={(v) => setBonusValue(v, `×${v / 1000}`)}
            />
          ) : info.unit === 'arrows' ? (
            <NumberField
              label="Arrows per shot"
              value={bonusValue}
              min={Math.min(1, bonusValue)}
              max={Math.max(10, bonusValue)}
              onChange={(v) => setBonusValue(v, String(v))}
            />
          ) : (
            <NumberField
              label={PLUS_LABEL[info.unit] ?? 'Bonus'}
              value={bonusValue}
              min={Math.min(0, bonusValue)}
              max={unlocked ? Math.max(UNLOCKED_MAX, bonusValue) : Math.max(999, bonusValue)}
              suffix={`+${bonusValue}`}
              onChange={(v) => setBonusValue(v, `+${v}`)}
            />
          )}
        </div>
      )}
      {bits !== 0 && (
        <label className="check" style={{ marginTop: 30 }}>
          <input
            type="checkbox"
            checked={isYellow(flag)}
            onChange={(e) => {
              const on = e.target.checked
              change(on ? `Made ${name} bonus top tier (★)` : `Made ${name} bonus normal tier`, (it) => {
                const f = it.mod?.flag ?? flag
                it.mod = { flag: (on ? f | YELLOW_BIT : f & 0x7fffffff) >>> 0, value: it.mod?.value ?? 0 }
              })
            }}
          />
          <span className="small">
            <span aria-hidden="true">★ </span>
            Top tier (yellow)
          </span>
        </label>
      )}
    </>
  )
}

function BonusSelect({
  bits,
  options,
  onChange,
}: {
  bits: number
  options: readonly (typeof MODIFIERS)[number][]
  onChange: (bits: number) => void
}) {
  const id = useId()
  const known = bits === 0 || options.some((o) => o.bit === bits)
  return (
    <div className="field" style={{ width: 180 }}>
      <label className="field-label" htmlFor={id}>
        Bonus
      </label>
      <select id={id} className="input" value={String(bits)} onChange={(e) => onChange(Number(e.target.value))}>
        <option value="0">No bonus</option>
        {options.map((o) => (
          <option key={o.bit} value={String(o.bit)}>
            {o.label}
          </option>
        ))}
        {!known && (
          <option value={String(bits)} disabled>
            Other bonus (0x{bits.toString(16)})
          </option>
        )}
      </select>
    </div>
  )
}

function ArmorControls({ item, name, change }: ControlProps) {
  const tierId = useId()
  const dyeId = useId()
  const r = resolveItem(item.actor)
  const base = r.base
  const tier = r.tier ?? 0
  const upgrades = base?.upgradable ? (base.upgrades ?? []) : []
  const dyeable = r.catalog?.dyeable === true
  const dyeKnown = item.value >= 0 && item.value < DYE_COLOURS.length
  if (!upgrades.length && !dyeable) return <span className="faint small" style={{ paddingTop: 'var(--s2)' }}>Cannot be upgraded or dyed.</span>
  return (
    <>
      {upgrades.length > 0 && base && (
        <div className="field" style={{ width: 180 }}>
          <label className="field-label" htmlFor={tierId}>
            Upgrade level
          </label>
          <select
            id={tierId}
            className="input"
            value={String(tier)}
            onChange={(e) => {
              const t = Number(e.target.value)
              const actor = t === 0 ? base.actor : upgrades[t - 1]
              change(t === 0 ? `Removed upgrades from ${name}` : `Upgraded ${name} to ★${t}`, (it) => void (it.actor = actor))
            }}
          >
            <option value="0">Not upgraded</option>
            {upgrades.map((_, i) => (
              <option key={i} value={String(i + 1)}>
                Level {i + 1} ({'★'.repeat(i + 1)})
              </option>
            ))}
          </select>
        </div>
      )}
      {dyeable && (
        <div className="field" style={{ width: 180 }}>
          <label className="field-label" htmlFor={dyeId}>
            Dye colour
          </label>
          <select
            id={dyeId}
            className="input"
            value={String(item.value)}
            onChange={(e) => {
              const v = Number(e.target.value)
              change(v === 0 ? `Removed dye from ${name}` : `Dyed ${name} ${DYE_COLOURS[v]}`, (it) => void (it.value = v))
            }}
          >
            {DYE_COLOURS.map((c, i) => (
              <option key={c} value={String(i)}>
                {i === 0 ? 'Original colour' : c}
              </option>
            ))}
            {!dyeKnown && (
              <option value={String(item.value)} disabled>
                Unknown ({item.value})
              </option>
            )}
          </select>
        </div>
      )}
    </>
  )
}

const TIMED = new Set([4, 5, 6, 10, 11, 12, 13, 16])

function defaultLevel(id: number): number {
  if (id === -1) return 0
  if (id === 2) return 4
  if (id === 14) return 1000
  if (id === 15) return 5
  return 1
}

function FoodControls({ item, name, change }: ControlProps) {
  const effId = useId()
  const lvlId = useId()
  const cook = item.cook
  if (!cook) return null
  const [quarters, seconds] = cook.recover
  const [effect, level] = cook.effect
  const eff = COOK_EFFECTS.find((e) => e.id === effect)
  const setCook = (label: string, fn: (c: NonNullable<PouchItem['cook']>) => void) =>
    change(label, (it) => {
      if (!it.cook) throw new Error(`${name} has no recipe data to edit.`)
      fn(it.cook)
    })
  return (
    <>
      <div style={W}>
        <NumberField
          label="Hearts restored"
          value={quarters / 4}
          min={0}
          max={Math.max(30, quarters / 4)}
          step={0.25}
          hint={formatHearts(quarters)}
          onChange={(v) => setCook(`Set ${name} hearts to ${v}`, (c) => void (c.recover = [Math.round(v * 4), c.recover[1]]))}
        />
      </div>
      <div className="field" style={{ width: 220 }}>
        <label className="field-label" htmlFor={effId}>
          Effect
        </label>
        <select
          id={effId}
          className="input"
          value={String(effect)}
          onChange={(e) => {
            const id = Number(e.target.value)
            const label = COOK_EFFECTS.find((x) => x.id === id)?.label ?? 'none'
            setCook(id === -1 ? `Removed effect from ${name}` : `Set ${name} effect to ${label}`, (c) => {
              c.effect = [id, defaultLevel(id)]
              if (!TIMED.has(id)) c.recover = [c.recover[0], 0]
              else if (c.recover[1] <= 0) c.recover = [c.recover[0], 180]
            })
          }}
        >
          {COOK_EFFECTS.map((e) => (
            <option key={e.id} value={String(e.id)}>
              {e.label}
            </option>
          ))}
          {!eff && (
            <option value={String(effect)} disabled>
              Other effect ({effect})
            </option>
          )}
        </select>
      </div>
      {TIMED.has(effect) && (
        <div className="field" style={{ width: 120 }}>
          <label className="field-label" htmlFor={lvlId}>
            Level
          </label>
          <select
            id={lvlId}
            className="input"
            value={String(level)}
            onChange={(e) => {
              const v = Number(e.target.value)
              setCook(`Set ${name} effect level to ${v}`, (c) => void (c.effect = [c.effect[0], v]))
            }}
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={String(n)}>
                Level {n}
              </option>
            ))}
            {![1, 2, 3].includes(level) && (
              <option value={String(level)} disabled>
                Level {level}
              </option>
            )}
          </select>
        </div>
      )}
      {effect === 2 && (
        <div style={W}>
          <NumberField
            label="Extra hearts"
            value={level / 4}
            min={0}
            max={Math.max(30, level / 4)}
            step={0.25}
            hint="Yellow hearts"
            onChange={(v) => setCook(`Set ${name} extra hearts to ${v}`, (c) => void (c.effect = [2, Math.round(v * 4)]))}
          />
        </div>
      )}
      {effect === 14 && (
        <div style={W}>
          <NumberField
            label="Stamina restored"
            value={level}
            min={Math.min(0, level)}
            max={Math.max(3000, level)}
            hint={`${level / 1000} wheels · 1000 = 1 wheel`}
            onChange={(v) => setCook(`Set ${name} stamina restored to ${v}`, (c) => void (c.effect = [14, v]))}
          />
        </div>
      )}
      {effect === 15 && (
        <div style={W}>
          <NumberField
            label="Extra stamina"
            value={level}
            min={Math.min(0, level)}
            max={Math.max(15, level)}
            hint="5 = 1 extra wheel"
            onChange={(v) => setCook(`Set ${name} extra stamina to ${v}`, (c) => void (c.effect = [15, v]))}
          />
        </div>
      )}
      {TIMED.has(effect) && (
        <div style={{ width: 130 }}>
          <DurationField
            label="Duration"
            seconds={seconds}
            onChange={(s) => setCook(`Set ${name} effect duration to ${formatDuration(s)}`, (c) => void (c.recover = [c.recover[0], s]))}
          />
        </div>
      )}
    </>
  )
}
