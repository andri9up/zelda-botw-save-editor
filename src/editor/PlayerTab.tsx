import { useId, useMemo } from 'react'
import type { TabProps } from './types'
import { NumberField, Notice } from '../ui/controls'
import { Icon, type IconName } from '../ui/Icon'
import { ItemIcon } from '../ui/ItemIcon'
import { LIMITS, RUNES, readPlayer, setMaxHearts, setMons, setRupees, setSlots, setStamina } from '../lib/save/player'
import { countByType, readPouch } from '../lib/save/inventory'
import { formatPlayTime, locationName } from '../lib/save/slot'
import type { GameData } from '../lib/save/gamedata'
import { HeartRow } from './player/HeartRow'
import { fmtNum, formatClock, formatHearts, formatStamina, staminaToVessels, vesselsToStamina } from './player/format'

const KOROK_TOTAL = 900
const MAX_VESSELS = staminaToVessels(LIMITS.staminaMax)

const CHAMPIONS = [
  { id: 'Zora', name: "Mipha's Grace", beast: 'Vah Ruta' },
  { id: 'Rito', name: "Revali's Gale", beast: 'Vah Medoh' },
  { id: 'Goron', name: "Daruk's Protection", beast: 'Vah Rudania' },
  { id: 'Gerudo', name: "Urbosa's Fury", beast: 'Vah Naboris' },
] as const

export function PlayerTab({ gd, edit, slot }: TabProps) {
  const p = useMemo(() => readPlayer(gd), [gd])
  const pouch = useMemo(() => readPouch(gd), [gd])
  const held = useMemo(() => countByType(pouch.items), [pouch])

  return (
    <div className="stack-l">
      <div className="grid-2">
        <Section title="Wallet" icon="rupee">
          <div className="stack">
            <div className="stack-s">
              <NumberField
                label="Rupees"
                value={p.rupees}
                min={0}
                max={LIMITS.rupees}
                hint={`0 to ${fmtNum(LIMITS.rupees)}`}
                onChange={(v) => edit(`Set rupees to ${fmtNum(v)}`, (g) => setRupees(g, v))}
              />
              <div className="row">
                <button
                  type="button"
                  className="btn btn-s"
                  disabled={p.rupees >= LIMITS.rupees}
                  onClick={() => {
                    const v = Math.min(LIMITS.rupees, p.rupees + 1000)
                    edit(`Set rupees to ${fmtNum(v)}`, (g) => setRupees(g, v))
                  }}
                >
                  Add 1,000
                </button>
                <button
                  type="button"
                  className="btn btn-s"
                  disabled={p.rupees >= LIMITS.rupees}
                  onClick={() => edit(`Set rupees to ${fmtNum(LIMITS.rupees)}`, (g) => setRupees(g, LIMITS.rupees))}
                >
                  Max rupees
                </button>
              </div>
            </div>
            {gd.has('CurrentMamo') && (
              <div className="stack-s">
                <NumberField
                  label="Mons"
                  value={p.mons}
                  min={0}
                  max={LIMITS.mons}
                  hint="Spent at Kilton's monster shop"
                  onChange={(v) => edit(`Set Mons to ${fmtNum(v)}`, (g) => setMons(g, v))}
                />
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-s"
                    disabled={p.mons >= LIMITS.mons}
                    onClick={() => edit(`Set Mons to ${fmtNum(LIMITS.mons)}`, (g) => setMons(g, LIMITS.mons))}
                  >
                    Max Mons
                  </button>
                </div>
              </div>
            )}
          </div>
        </Section>

        <Section title="Hearts and stamina" icon="heart">
          <div className="stack">
            <HeartsControl quarters={p.maxHearts} current={p.currentHearts} edit={edit} />
            <StaminaControl stamina={p.stamina} edit={edit} />
          </div>
        </Section>
      </div>

      <Section title="Inventory slots" icon="bag" intro="How many weapons, bows and shields Link can carry. Hestu gives more in the game for Korok seeds.">
        <div className="grid-3">
          {(
            [
              { kind: 'weapon', label: 'Weapon slots', value: p.weaponSlots, range: LIMITS.weaponSlots, held: held.sword, noun: 'weapons' },
              { kind: 'bow', label: 'Bow slots', value: p.bowSlots, range: LIMITS.bowSlots, held: held.bow, noun: 'bows' },
              { kind: 'shield', label: 'Shield slots', value: p.shieldSlots, range: LIMITS.shieldSlots, held: held.shield, noun: 'shields' },
            ] as const
          ).map((s) => {
            const [lo, hi] = s.range
            const min = Math.min(hi, Math.max(lo, s.held))
            return (
              <div key={s.kind} className="stack-s">
                <NumberField
                  label={s.label}
                  value={s.value}
                  min={min}
                  max={hi}
                  hint={
                    s.held > lo
                      ? `${lo} to ${hi}. Link carries ${s.held} ${s.noun}, so it can't go below ${min}.`
                      : `${lo} to ${hi}`
                  }
                  onChange={(v) => edit(`Set ${s.label.toLowerCase()} to ${v}`, (g) => setSlots(g, s.kind, v))}
                />
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-s"
                    disabled={s.value >= hi}
                    onClick={() => edit(`Set ${s.label.toLowerCase()} to ${hi}`, (g) => setSlots(g, s.kind, hi))}
                  >
                    Max ({hi})
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </Section>

      <div className="grid-2">
        <RunesSection gd={gd} edit={edit} />
        <ChampionsSection pouchItems={pouch.items} />
      </div>

      <InfoSection p={p} korokSeedsHeld={pouch.items.find((i) => i.actor === 'Obj_KorokNuts')?.value ?? 0} captionLocation={slot.caption?.location} />
    </div>
  )
}

function Section({ title, icon, intro, children }: { title: string; icon: IconName; intro?: string; children: React.ReactNode }) {
  const id = useId()
  return (
    <section className="card stack" aria-labelledby={id}>
      <div className="stack-s">
        <h3 id={id} className="row" style={{ gap: 'var(--s2)' }}>
          <Icon name={icon} />
          {title}
        </h3>
        {intro && <p className="muted small">{intro}</p>}
      </div>
      {children}
    </section>
  )
}

type Edit = TabProps['edit']

function HeartsControl({ quarters, current, edit }: { quarters: number; current: number; edit: Edit }) {
  const whole = Math.max(1, Math.floor(quarters / 4))
  const max = LIMITS.maxHeartsQuarters / 4
  const set = (hearts: number) => edit(`Set max hearts to ${hearts}`, (g) => setMaxHearts(g, hearts * 4))
  return (
    <div className="stack-s">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 180px' }}>
          <NumberField label="Max hearts" value={whole} min={1} max={max} hint={`1 to ${max}. Changing it also refills Link's health.`} onChange={set} />
        </div>
        <div className="stack-s" style={{ flex: '1 1 180px', paddingTop: 26 }}>
          <HeartRow quarters={quarters} />
          <span className="small muted num">
            {formatHearts(quarters)}
            {current < quarters ? ` (health now ${formatHearts(Math.max(0, current))})` : ''}
          </span>
        </div>
      </div>
      {quarters % 4 !== 0 && (
        <p className="small faint">
          This save has a quarter-heart amount ({formatHearts(quarters)}). Changing it here sets whole hearts.
        </p>
      )}
      <div className="row">
        <button type="button" className="btn btn-s" disabled={quarters >= LIMITS.maxHeartsQuarters} onClick={() => set(max)}>
          Max hearts ({max})
        </button>
        {current < quarters && (
          <button type="button" className="btn btn-s" onClick={() => edit('Refilled health', (g) => g.setS32('CurrentHart', quarters))}>
            Refill health
          </button>
        )}
      </div>
    </div>
  )
}

function StaminaControl({ stamina, edit }: { stamina: number; edit: Edit }) {
  const id = useId()
  const vessels = staminaToVessels(stamina)
  const exact = vessels >= 0 && vessels <= MAX_VESSELS && vesselsToStamina(vessels) === Math.round(stamina)
  const set = (v: number) => edit(`Set stamina to ${formatStamina(v)}`, (g) => setStamina(g, vesselsToStamina(v)))
  return (
    <div className="stack-s">
      <div className="field">
        <label className="field-label" htmlFor={id}>
          Stamina
        </label>
        <select id={id} className="input" value={exact ? vessels : 'custom'} onChange={(e) => set(Number(e.target.value))}>
          {!exact && (
            <option value="custom" disabled>
              Unusual value ({Math.round(stamina)})
            </option>
          )}
          {Array.from({ length: MAX_VESSELS + 1 }, (_, v) => (
            <option key={v} value={v}>
              {formatStamina(v)}
              {v === 0 ? ' (start)' : v === MAX_VESSELS ? ' (max)' : ''}
            </option>
          ))}
        </select>
        <span className="field-hint">One wheel is 5 stamina vessels. Each Goddess Statue upgrade adds 1 vessel.</span>
      </div>
      <div className="row">
        <button type="button" className="btn btn-s" disabled={vessels >= MAX_VESSELS} onClick={() => set(MAX_VESSELS)}>
          Max stamina (3 wheels)
        </button>
      </div>
    </div>
  )
}

type Rune = (typeof RUNES)[number]
const runeName = (flag: string) => RUNES.find((r) => r.flag === flag)?.name ?? flag

function RunesSection({ gd, edit }: { gd: GameData; edit: Edit }) {
  const has = (flag: string) => gd.tryBool(flag)
  const toggle = (r: Rune, on: boolean) => {
    const upgrades = RUNES.filter((u) => 'requires' in u && u.requires === r.flag && gd.has(u.flag) && has(u.flag))
    const label = on
      ? `Gave Link the ${r.name} rune`
      : upgrades.length
        ? `Removed ${r.name} (and ${upgrades.map((u) => u.name).join(', ')})`
        : `Removed the ${r.name} rune`
    edit(label, (g) => {
      g.setBool(r.flag, on)
      if (!on) for (const u of upgrades) g.setBool(u.flag, false)
    })
  }
  return (
    <Section title="Runes" icon="rune" intro="Sheikah Slate abilities. A + upgrade needs its base rune first.">
      <div className="stack-s">
        {RUNES.map((r) => {
          const present = gd.has(r.flag)
          const requires = 'requires' in r ? r.requires : undefined
          const blocked = !!requires && !has(requires)
          const checked = present && has(r.flag)
          const disabled = !present || (blocked && !checked)
          return (
            <label key={r.flag} className="check" style={{ opacity: disabled ? 0.6 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}>
              <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => toggle(r, e.target.checked)} />
              <span className="stack-s" style={{ gap: 2 }}>
                <span className="row" style={{ gap: 'var(--s2)' }}>
                  {r.name}
                  {'dlc' in r && <span className="badge">DLC 2</span>}
                </span>
                {!present ? (
                  <span className="small faint">Not in this game version's save.</span>
                ) : blocked && !checked ? (
                  <span className="small faint">Turn on {runeName(requires!)} first.</span>
                ) : 'dlc' in r ? (
                  <span className="small faint">Needs The Champions' Ballad (DLC 2).</span>
                ) : null}
              </span>
            </label>
          )
        })}
      </div>
      <p className="small faint">The amiibo rune is stored in caption.sav, not in this file, so it isn't edited here.</p>
    </Section>
  )
}

function ChampionsSection({ pouchItems }: { pouchItems: { actor: string; equipped: boolean }[] }) {
  return (
    <Section
      title="Champion abilities"
      icon="star"
      intro="Earned by finishing each Divine Beast. Shown for reference only: the game restores them on load from the Divine Beast progress."
    >
      <ul className="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {CHAMPIONS.map((c) => {
          const dlc = pouchItems.find((i) => i.actor === `Obj_DLC_HeroSoul_${c.id}`)
          const item = dlc ?? pouchItems.find((i) => i.actor === `Obj_HeroSoul_${c.id}`)
          return (
            <li key={c.id} className="list-row row-between">
              <span className="item-head" style={{ alignItems: 'center' }}>
                <ItemIcon actor={dlc ? `Obj_DLC_HeroSoul_${c.id}` : `Obj_HeroSoul_${c.id}`} size={36} />
                <span className="stack-s" style={{ gap: 0 }}>
                  <span>
                    {c.name}
                    {dlc ? ' +' : ''}
                  </span>
                  <span className="small faint">
                    {c.beast}
                    {dlc ? ' · upgraded (DLC 2)' : ''}
                  </span>
                </span>
              </span>
              {!item ? (
                <span className="badge">Not earned</span>
              ) : item.equipped ? (
                <span className="badge badge-done">Earned, turned on</span>
              ) : (
                <span className="badge">Earned, turned off</span>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function whereSaved(mapType: string, mapName: string): string {
  if (!mapType) return 'Unknown'
  if (mapType === 'MainField') return mapName ? `Hyrule, map square ${mapName}` : 'Hyrule'
  if (mapType === 'MainFieldDungeon') return mapName ? `Inside ${locationName(mapName)}` : 'Inside a shrine or Divine Beast'
  if (mapType === 'AocField') return 'Trial of the Sword (DLC 1)'
  return `${mapType}${mapName ? ` / ${mapName}` : ''}`
}

function InfoSection({
  p,
  korokSeedsHeld,
  captionLocation,
}: {
  p: ReturnType<typeof readPlayer>
  korokSeedsHeld: number
  captionLocation?: string
}) {
  const [x, y, z] = p.position.map((n) => Math.round(n))
  const items: { label: string; value: React.ReactNode; hint?: string }[] = [
    { label: 'Play time', value: formatPlayTime(p.playTimeSec) },
    { label: 'In-game time', value: `Day ${fmtNum(p.day)}, ${formatClock(p.timeOfDay)}` },
    {
      label: 'Where Link saved',
      value: captionLocation ? `${captionLocation}` : whereSaved(p.mapType, p.mapName),
      hint: captionLocation ? whereSaved(p.mapType, p.mapName) : undefined,
    },
    { label: 'Position', value: `x ${fmtNum(x)}, z ${fmtNum(z)}`, hint: `Height ${fmtNum(y)}. x is east, z is south.` },
    {
      label: 'Korok seeds found',
      value: `${fmtNum(p.koroksFound)} of ${KOROK_TOTAL}`,
      hint: `${fmtNum(korokSeedsHeld)} in the pouch right now (edit them in Inventory).`,
    },
  ]
  return (
    <Section title="About this save" icon="info" intro="Read only.">
      <dl className="grid-3" style={{ margin: 0 }}>
        {items.map((it) => (
          <div key={it.label} className="stack-s" style={{ gap: 2 }}>
            <dt className="field-label">{it.label}</dt>
            <dd className="num" style={{ margin: 0 }}>
              {it.value}
            </dd>
            {it.hint && <dd className="small faint" style={{ margin: 0 }}>{it.hint}</dd>}
          </div>
        ))}
      </dl>
      <Notice kind="plain">
        The Master Sword, Divine Beasts and memories are not editable yet: the game ties them to many story flags that we have not fully mapped.
      </Notice>
    </Section>
  )
}
