import { GameData } from './gamedata'
import { readPouch, writePouch, newPouchItem } from './inventory'
import { addStamps, findIconNear, readIcons, removeStampsAt, STAMP_ICONS, type MapIcon } from './stamps'
import koroks from '../../data/koroks.json'
import shrines from '../../data/shrines.json'
import locations from '../../data/locations.json'
import towers from '../../data/towers.json'
import bosses from '../../data/bosses.json'
import quests from '../../data/quests.json'
import memories from '../../data/memories.json'
import beasts from '../../data/divine-beasts.json'
import compendium from '../../data/compendium.json'
import regions from '../../data/regions.json'

export type CategoryId =
  | 'koroks'
  | 'shrines'
  | 'locations'
  | 'towers'
  | 'bosses'
  | 'sideQuests'
  | 'shrineQuests'
  | 'mainQuests'
  | 'memories'
  | 'beasts'
  | 'compendium'

export interface Target {
  id: string
  category: CategoryId
  name: string
  detail?: string
  region?: string
  x?: number
  y?: number
  z?: number
  done: boolean
  /** Shrines: found on the map but not finished. */
  discovered?: boolean
  dlc?: boolean
  /** Lynels have no per-instance defeat flag. */
  untracked?: boolean
}

export interface CategoryInfo {
  id: CategoryId
  label: string
  /** What counts towards the headline total (base game only). */
  total: number
  stampIcon?: keyof typeof STAMP_ICONS
  canMarkDone: boolean
  blurb: string
}

export const REGIONS: string[] = (regions as { name: string }[]).map((r) => r.name)
const REGION_CENTROID = new Map((regions as { name: string; centroid: { x: number; z: number } }[]).map((r) => [r.name, r.centroid]))

export const CATEGORIES: CategoryInfo[] = [
  { id: 'koroks', label: 'Korok Seeds', total: 900, stampIcon: 'leaf', canMarkDone: true, blurb: 'Hidden Koroks under rocks, in balloons, races and puzzles.' },
  { id: 'shrines', label: 'Shrines', total: 120, stampIcon: 'star', canMarkDone: true, blurb: 'The 120 Shrines of Trials (Champions’ Ballad shrines are listed separately).' },
  { id: 'locations', label: 'Locations', total: 187, stampIcon: 'chest', canMarkDone: true, blurb: 'Named places that count toward map completion. Walk near the place name to discover it.' },
  { id: 'towers', label: 'Towers', total: 15, stampIcon: 'chest', canMarkDone: false, blurb: 'Sheikah Towers reveal each region’s map. Activate them in game.' },
  { id: 'bosses', label: 'Hinox, Talus & Molduga', total: 84, stampIcon: 'skull', canMarkDone: true, blurb: '40 Hinox, 40 Stone Talus and 4 Molduga give Medals of Honor. Lynels are shown for reference.' },
  { id: 'sideQuests', label: 'Side Quests', total: 76, stampIcon: 'chest', canMarkDone: false, blurb: 'Side quests from the Adventure Log.' },
  { id: 'shrineQuests', label: 'Shrine Quests', total: 42, stampIcon: 'star', canMarkDone: false, blurb: 'Quests that reveal hidden shrines.' },
  { id: 'mainQuests', label: 'Main Quests', total: 15, stampIcon: 'chest', canMarkDone: false, blurb: 'Story quests.' },
  { id: 'memories', label: 'Captured Memories', total: 18, stampIcon: 'chest', canMarkDone: false, blurb: 'Find the places in Zelda’s photos to recover Link’s memories.' },
  { id: 'beasts', label: 'Divine Beasts', total: 4, stampIcon: 'skull', canMarkDone: false, blurb: 'Free the four Divine Beasts.' },
  { id: 'compendium', label: 'Hyrule Compendium', total: 385, canMarkDone: true, blurb: 'Photograph every creature, monster, material, weapon and treasure.' },
]

export function categoryInfo(id: CategoryId): CategoryInfo {
  return CATEGORIES.find((c) => c.id === id)!
}

type Pos = { x: number; y: number; z: number }
const pos = (e: Partial<Pos>) => (e.x === undefined ? {} : { x: e.x, y: e.y ?? 0, z: e.z ?? 0 })

/** The part of GameData that `getTargets` reads. */
export type FlagReader = Pick<GameData, 'has' | 'getU32' | 'tryS32'>

const flagOn = (gd: FlagReader, flag: string | undefined) => !!flag && gd.has(flag) && gd.getU32(flag) !== 0

/** A save where nothing is done yet: used to list targets without any save loaded. */
const NO_SAVE: FlagReader = { has: () => false, getU32: () => 0, tryS32: () => 0 }

interface KorokRow extends Pos { flag: string; kind: string; region: string; puzzle: string; near: string; nearDist: number }
interface ShrineRow extends Pos { index: number; name: string; subtitle: string; clearFlag: string; enterFlag: string; discoverFlag: string; region: string; dlc: boolean; shrineQuest?: string }
interface LocationRow extends Pos { flag: string; name: string; region: string }
interface TowerRow extends Pos { flag: string; name: string; region: string }
interface BossRow extends Pos { kind: string; name: string; actor: string; flag?: string; region: string; dlc: boolean; levelScaled?: boolean; masterModeOnly?: boolean }
interface QuestRow extends Partial<Pos> { name: string; kind: string; flag: string; dlc: boolean; giver?: string; locationName?: string; region?: string; collab?: boolean }
interface MemoryRow extends Partial<Pos> { title: string; kind: string; flag: string; region?: string }
interface BeastRow extends Pos { id: string; name: string; champion: string; flag: string; region: string }
interface CompendiumRow { no: number | null; actor: string; name: string; category: string; dlc: boolean; flag: string; photoSizeFlag: string; newFlag: string }

export const DATA = {
  koroks: koroks as KorokRow[],
  shrines: shrines as ShrineRow[],
  locations: locations as LocationRow[],
  towers: towers as TowerRow[],
  bosses: bosses as BossRow[],
  quests: quests as QuestRow[],
  memories: memories as MemoryRow[],
  beasts: (beasts as { beasts: BeastRow[] }).beasts,
  compendium: compendium as CompendiumRow[],
}

const COMPENDIUM_LABEL: Record<string, string> = {
  creatures: 'Creature',
  monsters: 'Monster',
  materials: 'Material',
  equipment: 'Equipment',
  treasure: 'Treasure',
}

export function getTargets(gd: FlagReader, category: CategoryId): Target[] {
  switch (category) {
    case 'koroks':
      return DATA.koroks.map((k) => ({
        id: k.flag,
        category,
        name: k.puzzle,
        detail: k.nearDist < 60 ? `At ${k.near}` : `${k.nearDist} m from ${k.near}`,
        region: k.region,
        ...pos(k),
        done: flagOn(gd, k.flag),
      }))
    case 'shrines':
      return DATA.shrines.map((s) => ({
        id: s.clearFlag,
        category,
        name: s.name,
        detail: s.subtitle + (s.shrineQuest ? ` · Shrine quest: ${s.shrineQuest}` : ''),
        region: s.region,
        ...pos(s),
        done: flagOn(gd, s.clearFlag),
        discovered: gd.tryS32(s.discoverFlag) !== 0,
        dlc: s.dlc,
      }))
    case 'locations':
      return DATA.locations.map((l) => ({ id: l.flag, category, name: l.name, region: l.region, ...pos(l), done: gd.tryS32(l.flag) !== 0 }))
    case 'towers':
      return DATA.towers.map((t) => ({ id: t.flag, category, name: t.name, region: t.region, ...pos(t), done: flagOn(gd, t.flag) }))
    case 'bosses':
      return DATA.bosses.map((b, i) => ({
        id: b.flag ?? `lynel-${i}`,
        category,
        name: b.name,
        detail:
          b.kind === 'lynel'
            ? 'Lynel · respawns on Blood Moon, not tracked' + (b.masterModeOnly ? ' · Master Mode only' : '')
            : b.kind[0].toUpperCase() + b.kind.slice(1),
        region: b.region,
        ...pos(b),
        done: flagOn(gd, b.flag),
        dlc: b.dlc,
        untracked: !b.flag,
      }))
    case 'sideQuests':
    case 'shrineQuests':
    case 'mainQuests': {
      const kind = { sideQuests: 'side', shrineQuests: 'shrine', mainQuests: 'main' }[category]
      return DATA.quests
        .filter((q) => q.kind === kind)
        .map((q) => ({
          id: q.flag,
          category,
          name: q.name,
          detail: [q.giver && `From ${q.giver}`, q.locationName].filter(Boolean).join(' · ') || undefined,
          region: q.region,
          ...pos(q),
          done: flagOn(gd, q.flag),
          dlc: q.dlc || q.collab,
        }))
    }
    case 'memories':
      return DATA.memories
        .filter((m) => m.kind !== 'final')
        .map((m) => ({
          id: m.flag,
          category,
          name: m.title,
          detail: m.kind === 'champion' ? 'Champion memory (plays inside the Divine Beast)' : undefined,
          region: m.region,
          ...pos(m),
          done: flagOn(gd, m.flag),
        }))
    case 'beasts':
      return DATA.beasts.map((b) => ({ id: b.flag, category, name: b.name, detail: `${b.champion}'s Divine Beast`, region: b.region, ...pos(b), done: flagOn(gd, b.flag) }))
    case 'compendium':
      return DATA.compendium.map((c) => ({
        id: c.flag,
        category,
        name: c.name,
        detail: `${c.no ? `#${c.no} · ` : ''}${COMPENDIUM_LABEL[c.category] ?? c.category}`,
        done: flagOn(gd, c.flag),
        dlc: c.dlc,
      }))
  }
}

/** Every target of a category with `done: false` (same ids, names and positions as `getTargets`). */
export function noSaveTargets(category: CategoryId): Target[] {
  return getTargets(NO_SAVE, category)
}

export interface Progress {
  done: number
  total: number
}

/** Headline progress counts base-game, trackable entries only. */
export function progress(targets: readonly Target[]): Progress {
  const counted = targets.filter((t) => !t.dlc && !t.untracked)
  return { done: counted.filter((t) => t.done).length, total: counted.length }
}

// ---- stamps ------------------------------------------------------------------------------------

export function hasPosition(t: Target): t is Target & Pos {
  return t.x !== undefined && t.z !== undefined
}

/** Link's saved world position, or null when he is inside a shrine/beast (local coordinates). */
export function linkWorldPosition(gd: GameData): Pos | null {
  if (!gd.has('PlayerSavePos')) return null
  const type = gd.tryString('PlayerSavePosMapType', 32)
  if (type && type !== 'MainField') return null
  const [x, y, z] = gd.getVec('PlayerSavePos', 3)
  return { x, y, z }
}

export function sortByDistance<T extends Target>(targets: T[], from: { x: number; z: number } | null, region?: string): T[] {
  const origin = from ?? (region ? REGION_CENTROID.get(region) : undefined) ?? null
  if (!origin) return targets
  return [...targets].sort((a, b) => dist(a, origin) - dist(b, origin))
}

function dist(t: Target, o: { x: number; z: number }) {
  return t.x === undefined ? Infinity : Math.hypot(t.x - o.x, (t.z ?? 0) - o.z)
}

const iconFor = (t: Target) => STAMP_ICONS[categoryInfo(t.category).stampIcon ?? 'chest']

/** Targets that carry a stamp with their category's icon (i.e. stamps this editor would have placed). */
export function stampedTargets(icons: readonly MapIcon[], targets: readonly Target[]): Target[] {
  return targets.filter((t) => hasPosition(t) && findIconNear(icons, t as Pos, iconFor(t)))
}

/** Places stamps on unfinished targets (already sorted). Returns how many were placed. */
export function stampTargets(gd: GameData, targets: readonly Target[], icon: keyof typeof STAMP_ICONS): number {
  const todo = targets.filter((t) => !t.done && !t.untracked && hasPosition(t)) as (Target & Pos)[]
  return addStamps(gd, todo, STAMP_ICONS[icon])
}

/** Every category target that has a stamp on it and is now finished. */
export function finishedStamped(gd: GameData): Target[] {
  const icons = readIcons(gd)
  if (!icons.length) return []
  const out: Target[] = []
  for (const c of CATEGORIES) {
    if (!c.stampIcon) continue
    for (const t of stampedTargets(icons, getTargets(gd, c.id))) if (t.done) out.push(t)
  }
  return dedupeByPosition(out)
}

/** Every stamp that sits on a known 100% target with that category's icon (placed by this editor). */
export function editorStamps(gd: GameData): Target[] {
  const icons = readIcons(gd)
  if (!icons.length) return []
  const out: Target[] = []
  for (const c of CATEGORIES) {
    if (!c.stampIcon) continue
    out.push(...stampedTargets(icons, getTargets(gd, c.id)))
  }
  return dedupeByPosition(out)
}

function dedupeByPosition(ts: Target[]): Target[] {
  const seen = new Set<string>()
  return ts.filter((t) => {
    const k = `${Math.round(t.x!)}:${Math.round(t.z!)}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function unstampTargets(gd: GameData, targets: readonly Target[]): number {
  return removeStampsAt(gd, targets.filter(hasPosition).map((t) => ({ x: t.x!, y: t.y ?? 0, z: t.z!, icon: iconFor(t) })))
}

// ---- mark as done ------------------------------------------------------------------------------

function isDoneNow(gd: GameData, t: Target): boolean {
  if (!gd.has(t.id)) return t.done
  return t.category === 'locations' ? gd.getS32(t.id) !== 0 : gd.getU32(t.id) !== 0
}

function bumpS32(gd: GameData, flag: string, by: number, max = 0x7fffffff) {
  if (gd.has(flag)) gd.setS32(flag, Math.min(max, gd.getS32(flag) + by))
}

function addToPouch(gd: GameData, actor: string, count: number, exact?: number) {
  const pouch = readPouch(gd)
  const existing = pouch.items.find((i) => i.actor === actor)
  if (existing) existing.value = Math.min(999, exact ?? existing.value + count)
  else pouch.items.push(newPouchItem(actor, exact ?? count))
  writePouch(gd, pouch)
}

/**
 * Marks targets as done, replaying the same flag changes the game makes (derived by diffing real
 * saves before/after). Only categories with `canMarkDone` are supported. Returns how many changed.
 */
export function markDone(gd: GameData, targets: readonly Target[]): number {
  let changed = 0
  let seeds = 0
  let orbs = 0
  for (const t of targets) {
    // Re-check on this save: `t.done` may be stale (e.g. a list rendered before an undo/redo).
    if (t.untracked || isDoneNow(gd, t)) continue
    switch (t.category) {
      case 'koroks':
        gd.setBool(t.id, true)
        seeds++
        break
      case 'shrines': {
        const s = DATA.shrines.find((x) => x.clearFlag === t.id)!
        const n = String(s.index).padStart(3, '0')
        gd.setBool(s.clearFlag, true)
        gd.setBool(s.enterFlag, true)
        if (gd.has(`Open_Dungeon${n}`)) gd.setBool(`Open_Dungeon${n}`, true)
        if (gd.tryS32(s.discoverFlag) === 0) gd.setS32(s.discoverFlag, 1)
        if (!s.dlc) {
          bumpS32(gd, 'DungeonClearCounter', 1, 120)
          orbs++
        }
        break
      }
      case 'locations':
        if (gd.getS32(t.id) === 0) gd.setS32(t.id, 1)
        break
      case 'bosses': {
        gd.setBool(t.id, true)
        const b = DATA.bosses.find((x) => x.flag === t.id)
        // The all-day Stalnox shares the normal Stalnox counter.
        if (b) bumpS32(gd, `Defeated_${b.actor.replace(/_AllDay$/, '')}_Num`, 1)
        break
      }
      case 'compendium': {
        const c = DATA.compendium.find((x) => x.flag === t.id)!
        gd.setBool(c.flag, true)
        if (gd.has(c.newFlag)) gd.setBool(c.newFlag, true)
        break
      }
      default:
        continue
    }
    changed++
  }
  if (seeds) {
    bumpS32(gd, 'HiddenKorok_Number', seeds, 900)
    if (gd.has('HiddenKorok_First')) gd.setBool('HiddenKorok_First', true)
    addToPouch(gd, 'Obj_KorokNuts', seeds)
  }
  if (orbs) {
    const held = gd.tryS32('DungeonClearSealNum')
    const add = Math.max(0, Math.min(124 - held, orbs))
    if (add) {
      gd.setS32('DungeonClearSealNum', held + add)
      // The pouch Spirit Orb stack mirrors DungeonClearSealNum.
      addToPouch(gd, 'Obj_DungeonClearSeal', add, held + add)
    }
  }
  return changed
}
