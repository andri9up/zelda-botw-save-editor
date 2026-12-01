import type { GameData } from '../../lib/save/gamedata'
import {
  CATEGORIES,
  REGIONS,
  categoryInfo,
  editorStamps,
  finishedStamped,
  getTargets,
  hasPosition,
  linkWorldPosition,
  sortByDistance,
  stampTargets,
  unstampTargets,
  type CategoryId,
  type Target,
} from '../../lib/save/completion'
import { MATCH_RADIUS, STAMP_ICONS, findIconNear, readIcons, stampBudget, type MapIcon, type StampIcon } from '../../lib/save/stamps'

/** Singular / plural nouns for labels and toasts ("Stamped 12 missing Koroks in Hateno"). */
export const NOUN: Record<CategoryId, [string, string]> = {
  koroks: ['Korok', 'Koroks'],
  shrines: ['shrine', 'shrines'],
  locations: ['location', 'locations'],
  towers: ['tower', 'towers'],
  bosses: ['boss', 'bosses'],
  sideQuests: ['side quest', 'side quests'],
  shrineQuests: ['shrine quest', 'shrine quests'],
  mainQuests: ['main quest', 'main quests'],
  memories: ['memory', 'memories'],
  beasts: ['Divine Beast', 'Divine Beasts'],
  compendium: ['Compendium entry', 'Compendium entries'],
}

export const noun = (c: CategoryId, n: number) => NOUN[c][n === 1 ? 0 : 1]
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const ICON_NAME_LABEL: Record<StampIcon, string> = { leaf: 'leaf', star: 'star', skull: 'skull', chest: 'chest' }

/** Categories that can be stamped on the in-game map. */
export const STAMP_CATEGORIES = CATEGORIES.filter((c) => c.stampIcon)

export const stampIconOf = (c: CategoryId): StampIcon => categoryInfo(c).stampIcon ?? 'chest'

/** Still to do and counted: not finished, has a defeat/clear flag, base game only. */
export const isMissing = (t: Target) => !t.done && !t.untracked && !t.dlc

const regionOrder = new Map(REGIONS.map((r, i) => [r, i]))

/** Tracker order when Link's position is unknown: by region, then by name. */
export function sortByRegion<T extends Target>(ts: T[]): T[] {
  return [...ts].sort(
    (a, b) =>
      (regionOrder.get(a.region ?? '') ?? 99) - (regionOrder.get(b.region ?? '') ?? 99) || a.name.localeCompare(b.name),
  )
}

export interface StampPlan {
  category: CategoryId
  region: string | null
  icon: StampIcon
  /** Missing targets in scope (base game, trackable). */
  missing: number
  /** Missing targets without a map position (never stamped). */
  noPosition: number
  /** Missing targets that already carry a stamp of any kind. */
  alreadyStamped: number
  /** Missing, positioned, not yet stamped; nearest first. */
  candidates: Target[]
  free: number
  /** Exactly how many stamps "Place stamps" will add (dry run). */
  willPlace: number
  /** Unfinished DLC entries in scope (not stamped). */
  dlcSkipped: number
  /** True when ordering is by distance from Link's saved position. */
  fromLink: boolean
}

/** Missing, stampable targets in a category/region, sorted nearest first. */
export function stampCandidates(gd: GameData, category: CategoryId, region: string | null, icons: readonly MapIcon[] = readIcons(gd)) {
  const link = linkWorldPosition(gd)
  const all = getTargets(gd, category).filter((t) => !region || t.region === region)
  const inScope = all.filter(isMissing)
  const dlcSkipped = all.filter((t) => t.dlc && !t.done && !t.untracked).length
  const positioned = inScope.filter(hasPosition)
  const free = positioned.filter((t) => !findIconNear(icons, { x: t.x!, y: t.y ?? 0, z: t.z! }))
  return {
    inScope,
    dlcSkipped,
    noPosition: inScope.length - positioned.length,
    alreadyStamped: positioned.length - free.length,
    candidates: sortByDistance(free, link, region ?? undefined),
    fromLink: !!link,
  }
}

export function planStamps(gd: GameData, category: CategoryId, region: string | null): StampPlan {
  const icon = stampIconOf(category)
  const c = stampCandidates(gd, category, region)
  const free = stampBudget(gd).free
  let willPlace = 0
  if (c.candidates.length && free) {
    const dry = gd.clone()
    willPlace = stampTargets(dry, c.candidates, icon)
  }
  return {
    category,
    region,
    icon,
    missing: c.inScope.length,
    noPosition: c.noPosition,
    alreadyStamped: c.alreadyStamped,
    dlcSkipped: c.dlcSkipped,
    candidates: c.candidates,
    free,
    willPlace,
    fromLink: c.fromLink,
  }
}

/** Missing counts per region for the region chips (same predicate as the plan). */
export function missingByRegion(gd: GameData, category: CategoryId): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of getTargets(gd, category)) {
    if (!isMissing(t) || !t.region) continue
    out.set(t.region, (out.get(t.region) ?? 0) + 1)
  }
  return out
}

/** Places stamps for the current plan on `gd`. Returns how many were placed. */
export function applyStampPlan(gd: GameData, category: CategoryId, region: string | null): number {
  const { candidates } = stampCandidates(gd, category, region)
  return stampTargets(gd, candidates, stampIconOf(category))
}

/**
 * Stamps on finished targets that are safe to remove: several categories share an icon and a spot
 * (a quest at a named location, a tower that is also a location), so a stamp is kept while any
 * unfinished target with the same icon still sits under it.
 */
export function removableFinished(gd: GameData): Target[] {
  const finished = finishedStamped(gd)
  if (!finished.length) return finished
  const open: { icon: StampIcon; x: number; z: number }[] = []
  for (const c of STAMP_CATEGORIES)
    for (const t of getTargets(gd, c.id)) if (!t.done && !t.untracked && hasPosition(t)) open.push({ icon: c.stampIcon!, x: t.x!, z: t.z! })
  return finished.filter((f) => {
    const icon = stampIconOf(f.category)
    return !open.some((o) => o.icon === icon && Math.hypot(o.x - f.x!, o.z - f.z!) <= MATCH_RADIUS)
  })
}

export interface FinishedGroup {
  category: CategoryId
  region: string | null
  targets: Target[]
}

export function groupByCategoryRegion(ts: readonly Target[]): FinishedGroup[] {
  const groups = new Map<string, FinishedGroup>()
  for (const t of ts) {
    const key = `${t.category}|${t.region ?? ''}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { category: t.category, region: t.region ?? null, targets: [] }))
    g.targets.push(t)
  }
  return [...groups.values()]
}

/**
 * Removes stamps on finished targets. With `refill`, each category/region group gets up to as many
 * new stamps (next nearest missing ones) as it lost.
 */
export function cleanupFinished(gd: GameData, finished: readonly Target[], refill: boolean): { removed: number; added: number } {
  const removed = unstampTargets(gd, finished)
  let added = 0
  if (refill && removed) {
    for (const g of groupByCategoryRegion(finished)) {
      const { candidates } = stampCandidates(gd, g.category, g.region)
      added += stampTargets(gd, candidates.slice(0, g.targets.length), stampIconOf(g.category))
    }
  }
  return { removed, added }
}

/** Slots of icons that sit exactly on a known target with that category's stamp icon. */
export function editorStampSlots(gd: GameData, icons: readonly MapIcon[] = readIcons(gd)): Set<number> {
  const slots = new Set<number>()
  for (const t of editorStamps(gd)) {
    const hit = findIconNear(icons, { x: t.x!, y: t.y ?? 0, z: t.z! }, STAMP_ICONS[stampIconOf(t.category)])
    if (hit) slots.add(hit.slot)
  }
  return slots
}

/** Runs a mutation on a throwaway copy, to know its outcome before recording it with a label. */
export function dryRun<T>(gd: GameData, fn: (g: GameData) => T): T {
  return fn(gd.clone())
}

export const fmtPos = (t: { x?: number; z?: number }) => (t.x === undefined || t.z === undefined ? null : `${Math.round(t.x)}, ${Math.round(t.z)}`)
