import { GameData } from './gamedata'

/**
 * In-game map stamps and pins share two parallel arrays (200 slots):
 *   MapApp_MapIconNo  s32   icon id, -1 = empty
 *   MapApp_MapIconPos vec3f world position, empty = (-100000, 0, 0)
 * The game appends to the first free slot and expects the used slots to be packed.
 * Stamps are icon ids 27..35 (the game shows at most 100), pins are 37..41 (one of each colour).
 */

export const ICON_NO = 'MapApp_MapIconNo'
export const ICON_POS = 'MapApp_MapIconPos'
export const EMPTY_POS: [number, number, number] = [-100000, 0, 0]
export const MAX_STAMPS = 100

export const STAMP_ICONS = {
  star: 31,
  chest: 32,
  skull: 33,
  leaf: 34,
} as const
export type StampIcon = keyof typeof STAMP_ICONS

export const ICON_LABEL: Record<number, string> = {
  27: 'Stamp',
  28: 'Stamp',
  29: 'Stamp',
  30: 'Stamp',
  31: 'Star',
  32: 'Chest',
  33: 'Skull',
  34: 'Leaf',
  35: 'Stamp',
  37: 'Pin',
  38: 'Pin',
  39: 'Pin',
  40: 'Pin',
  41: 'Pin',
}

export interface MapIcon {
  slot: number
  icon: number
  x: number
  y: number
  z: number
}

export const isStamp = (icon: number) => icon >= 27 && icon <= 35
export const isPin = (icon: number) => icon >= 37 && icon <= 41

export function supportsStamps(gd: GameData): boolean {
  return gd.has(ICON_NO) && gd.has(ICON_POS) && gd.length(ICON_POS, 3) === gd.length(ICON_NO)
}

export function readIcons(gd: GameData): MapIcon[] {
  if (!supportsStamps(gd)) return []
  const out: MapIcon[] = []
  const n = gd.length(ICON_NO)
  for (let i = 0; i < n; i++) {
    const icon = gd.getS32(ICON_NO, i)
    if (icon === -1) continue
    const [x, y, z] = gd.getVec(ICON_POS, 3, i)
    out.push({ slot: i, icon, x, y, z })
  }
  return out
}

export function stampBudget(gd: GameData) {
  const icons = readIcons(gd)
  const stamps = icons.filter((i) => isStamp(i.icon)).length
  const slots = gd.has(ICON_NO) ? gd.length(ICON_NO) : 0
  return {
    stamps,
    pins: icons.filter((i) => isPin(i.icon)).length,
    used: icons.length,
    free: Math.max(0, Math.min(MAX_STAMPS - stamps, slots - icons.length)),
  }
}

/** Writes the icon list back packed into slots 0..n-1 and clears the rest. */
function writeIcons(gd: GameData, icons: Omit<MapIcon, 'slot'>[]) {
  const n = gd.length(ICON_NO)
  if (icons.length > n) throw new RangeError('Too many map icons')
  for (let i = 0; i < n; i++) {
    const ic = icons[i]
    const curIcon = gd.getS32(ICON_NO, i)
    if (!ic) {
      if (curIcon !== -1) {
        gd.setS32(ICON_NO, -1, i)
        gd.setVec(ICON_POS, EMPTY_POS, i)
      }
      continue
    }
    gd.setS32(ICON_NO, ic.icon, i)
    gd.setVec(ICON_POS, [ic.x, ic.y, ic.z], i)
  }
}

export interface Placeable {
  x: number
  y: number
  z: number
}

/** XZ distance under which an existing stamp is treated as "already marking" a target. */
export const MATCH_RADIUS = 2

/** A stamp near `p`. With `icon`, only stamps of that icon count (used to recognise our own stamps). */
export function findIconNear(icons: readonly MapIcon[], p: Placeable, icon?: number, radius = MATCH_RADIUS): MapIcon | undefined {
  return icons.find((i) => isStamp(i.icon) && (icon === undefined || i.icon === icon) && Math.hypot(i.x - p.x, i.z - p.z) <= radius)
}

/**
 * Adds stamps for the given targets (already ordered by priority), skipping targets that already
 * have a stamp. Never touches existing icons. Returns how many were placed.
 */
export function addStamps(gd: GameData, targets: readonly Placeable[], icon: number): number {
  const icons = readIcons(gd)
  const budget = stampBudget(gd).free
  const list: Omit<MapIcon, 'slot'>[] = icons.map(({ icon, x, y, z }) => ({ icon, x, y, z }))
  let placed = 0
  for (const t of targets) {
    if (placed >= budget) break
    if (findIconNear(icons, t) || list.some((l) => isStamp(l.icon) && Math.hypot(l.x - t.x, l.z - t.z) <= MATCH_RADIUS)) continue
    list.push({ icon, x: t.x, y: t.y, z: t.z })
    placed++
  }
  if (placed) writeIcons(gd, list)
  return placed
}

/** Removes stamps of `icon` that sit on any of the given points (never pins, never other icons). */
export function removeStampsAt(gd: GameData, points: readonly (Placeable & { icon: number })[]): number {
  const icons = readIcons(gd)
  const keep = icons.filter((i) => !(isStamp(i.icon) && points.some((p) => p.icon === i.icon && Math.hypot(i.x - p.x, i.z - p.z) <= MATCH_RADIUS)))
  const removed = icons.length - keep.length
  if (removed) writeIcons(gd, keep.map(({ icon, x, y, z }) => ({ icon, x, y, z })))
  return removed
}

export function removeIconSlots(gd: GameData, slots: readonly number[]): number {
  const icons = readIcons(gd)
  const keep = icons.filter((i) => !slots.includes(i.slot))
  const removed = icons.length - keep.length
  if (removed) writeIcons(gd, keep.map(({ icon, x, y, z }) => ({ icon, x, y, z })))
  return removed
}
