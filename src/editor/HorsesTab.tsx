import { useEffect, useId, useMemo, useState } from 'react'
import type { TabProps } from './types'
import { Icon } from '../ui/Icon'
import { HORSE_GEAR, HORSE_TYPES, horseTypeName, readHorses, writeHorse, type Horse } from '../lib/save/player'
import { formatPlayTime } from '../lib/save/slot'

/** Horse_UserName is string64: 63 bytes of UTF-8 plus the terminator. */
const HORSE_NAME_MAX_BYTES = 63
/** Rough length of names the game shows; longer names get a warning, not an error. */
const HORSE_NAME_SOFT_LIMIT = 10

const encoder = new TextEncoder()
const byteLength = (s: string) => encoder.encode(s).length
const charLength = (s: string) => Array.from(s).length

export function HorsesTab({ gd, edit }: TabProps) {
  const horses = useMemo(() => readHorses(gd), [gd])
  const active = gd.tryS32('Horse_ActiveIndex', -1)

  if (!horses.length) {
    return (
      <div className="card empty stack-s" style={{ alignItems: 'center' }}>
        <Icon name="horse" size={28} />
        <p>No horses registered. Tame a horse and register it at a stable first.</p>
      </div>
    )
  }

  return (
    <div className="stack">
      <p className="muted small">
        Horses registered at stables ({horses.length} of 5). You can rename them, change their look, gear and bond. New horses can only be added in the
        game.
      </p>
      <div className="grid-2">
        {horses.map((h) => (
          <HorseCard
            key={h.index}
            horse={h}
            out={active === h.index}
            rideTimeSec={gd.tryS32('Horse_RideTimeSec', 0, h.index)}
            onSave={(label, next) => edit(label, (g) => writeHorse(g, next))}
          />
        ))}
      </div>
    </div>
  )
}

function HorseCard({
  horse,
  out,
  rideTimeSec,
  onSave,
}: {
  horse: Horse
  out: boolean
  rideTimeSec: number
  onSave: (label: string, next: Horse) => boolean
}) {
  const ids = { title: useId(), name: useId(), nameHint: useId(), type: useId(), saddle: useId(), bridle: useId(), bond: useId() }
  const display = horse.name || 'Unnamed horse'
  const [name, setName] = useState(horse.name)
  useEffect(() => setName(horse.name), [horse.name])

  const bondPct = Math.round(horse.bond * 100)
  const [bond, setBond] = useState(bondPct)
  useEffect(() => setBond(bondPct), [bondPct])

  const trimmed = name.trim()
  const bytes = byteLength(trimmed)
  const nameError = !trimmed ? 'A horse needs a name.' : bytes > HORSE_NAME_MAX_BYTES ? `Too long for the save (${bytes} of ${HORSE_NAME_MAX_BYTES} bytes).` : ''
  const nameWarn = !nameError && charLength(trimmed) > HORSE_NAME_SOFT_LIMIT

  const commitName = () => {
    if (nameError) return
    if (trimmed === horse.name) return setName(horse.name)
    onSave(`Renamed horse "${display}" to "${trimmed}"`, { ...horse, name: trimmed })
  }
  const commitBond = (pct: number) => {
    if (pct === bondPct) return
    onSave(`Set ${display}'s bond to ${pct}%`, { ...horse, bond: pct / 100 })
  }

  const typeOptions = HORSE_TYPES.some((t) => t.actor === horse.actor) ? HORSE_TYPES : [{ actor: horse.actor, name: horseTypeName(horse.actor) }, ...HORSE_TYPES]

  return (
    <section className="card stack" aria-labelledby={ids.title}>
      <div className="row-between">
        <h3 id={ids.title} className="row" style={{ gap: 'var(--s2)' }}>
          <Icon name="horse" />
          {display}
        </h3>
        <span className="row" style={{ gap: 'var(--s2)' }}>
          {out && <span className="badge badge-accent">Out with Link</span>}
          <span className="badge">Stable slot {horse.index + 1}</span>
        </span>
      </div>

      <div className="field">
        <label className="field-label" htmlFor={ids.name}>
          Name
        </label>
        <input
          id={ids.name}
          className="input"
          value={name}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={ids.nameHint}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitName()
            if (e.key === 'Escape') setName(horse.name)
          }}
        />
        <span id={ids.nameHint} className="field-hint" style={nameError ? { color: 'var(--danger)' } : nameWarn ? { color: 'var(--warn)' } : undefined}>
          {nameError ||
            (nameWarn
              ? `Longer than about ${HORSE_NAME_SOFT_LIMIT} characters. The game only shows short names, so it may look cut off.`
              : 'Press Enter or leave the field to save the name.')}
        </span>
      </div>

      <div className="field">
        <label className="field-label" htmlFor={ids.type}>
          Coat and breed
        </label>
        <select
          id={ids.type}
          className="input"
          value={horse.actor}
          onChange={(e) => {
            const actor = e.target.value
            onSave(`Changed ${display} to ${horseTypeName(actor)}`, { ...horse, actor })
          }}
        >
          {typeOptions.map((t) => (
            <option key={t.actor} value={t.actor}>
              {t.name}
            </option>
          ))}
        </select>
        <span className="field-hint">Sets the horse's look and its base speed and stamina.</span>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <GearSelect id={ids.saddle} label="Saddle" prefix="GameRomHorseSaddle_" value={horse.saddle} onChange={(v, n) => onSave(`Gave ${display} the ${n} saddle`, { ...horse, saddle: v })} />
        <GearSelect id={ids.bridle} label="Bridle" prefix="GameRomHorseReins_" value={horse.bridle} onChange={(v, n) => onSave(`Gave ${display} the ${n} bridle`, { ...horse, bridle: v })} />
      </div>

      <div className="field">
        <div className="row-between">
          <label className="field-label" htmlFor={ids.bond}>
            Bond
          </label>
          <span className="num small">{bond}%</span>
        </div>
        <input
          id={ids.bond}
          type="range"
          min={0}
          max={100}
          step={1}
          value={bond}
          aria-valuetext={`${bond}%`}
          onChange={(e) => setBond(Number(e.target.value))}
          onPointerUp={(e) => commitBond(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commitBond(Number((e.target as HTMLInputElement).value))}
          onBlur={(e) => commitBond(Number(e.target.value))}
        />
        <div className="row-between">
          <span className="field-hint">A high bond makes the horse obey without soothing.</span>
          <button type="button" className="btn btn-s" disabled={bondPct >= 100} onClick={() => commitBond(100)}>
            Max bond
          </button>
        </div>
      </div>

      {rideTimeSec > 0 && <p className="small faint">Ridden for {formatPlayTime(rideTimeSec)}.</p>}
    </section>
  )
}

function GearSelect({
  id,
  label,
  prefix,
  value,
  onChange,
}: {
  id: string
  label: string
  prefix: string
  value: string
  onChange: (actor: string, name: string) => void
}) {
  const options = HORSE_GEAR.map((g) => ({ actor: `${prefix}${g.id}`, name: g.name }))
  if (!options.some((o) => o.actor === value)) {
    options.unshift({ actor: value, name: value ? `Special (${value.slice(prefix.length) || value})` : 'None' })
  }
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="input"
        value={value}
        onChange={(e) => {
          const o = options.find((x) => x.actor === e.target.value)!
          onChange(o.actor, o.name.replace(' (DLC 2)', ''))
        }}
      >
        {options.map((o) => (
          <option key={o.actor || 'none'} value={o.actor}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  )
}
