import { GameData } from './gamedata'
import { POUCH_CAPS, POUCH_TYPES, catalogItem, resolveItem, type PouchType } from '../data/items'

/**
 * The pouch is one packed list of 420 slots (PorchItem / PorchItem_Value1 / PorchItem_EquipFlag)
 * grouped by type. Weapon bonuses live in per-type arrays indexed by "nth sword/bow/shield", and
 * cook data lives in arrays indexed by "nth food item". We decode everything into one model and
 * re-encode every parallel array from it, so bonuses and recipes can never drift onto other items.
 */

export interface Modifier {
  /** act::WeaponModifier bit field; 0 = none. Bit 31 = yellow (★) variant. */
  flag: number
  value: number
}

export interface CookData {
  /** StaminaRecover: [health in quarter hearts, effect duration in seconds] */
  recover: [number, number]
  /** CookEffect0: [effect id (-1 none), level] */
  effect: [number, number]
  /** CookEffect1: [sell price, unused] */
  extra: [number, number]
  materials: [string, string, string, string, string]
}

export interface PouchItem {
  actor: string
  /** Count, durability × 100, or dye colour (armor), depending on type. */
  value: number
  equipped: boolean
  type: PouchType
  mod?: Modifier
  cook?: CookData
}

export interface Pouch {
  items: PouchItem[]
}

const NAMES = { item: 'PorchItem', value: 'PorchItem_Value1', equip: 'PorchItem_EquipFlag' }
const MOD_ARRAYS: Partial<Record<PouchType, { flag: string; value: string }>> = {
  sword: { flag: 'PorchSword_FlagSp', value: 'PorchSword_ValueSp' },
  bow: { flag: 'PorchBow_FlagSp', value: 'PorchBow_ValueSp' },
  shield: { flag: 'PorchShield_FlagSp', value: 'PorchShield_ValueSp' },
}
const COOK = {
  recover: 'StaminaRecover',
  effect: 'CookEffect0',
  extra: 'CookEffect1',
  materials: ['CookMaterialName0', 'CookMaterialName1', 'CookMaterialName2', 'CookMaterialName3', 'CookMaterialName4'],
}

export const MODIFIERS = [
  { bit: 0x001, label: 'Attack Up', short: 'Attack', for: ['sword', 'bow'] as PouchType[], unit: 'attack' },
  { bit: 0x002, label: 'Durability Up', short: 'Durability', for: ['sword', 'bow', 'shield'] as PouchType[], unit: 'durability' },
  { bit: 0x004, label: 'Critical Hit', short: 'Critical', for: ['sword'] as PouchType[], unit: 'none' },
  { bit: 0x008, label: 'Long Throw', short: 'Long throw', for: ['sword'] as PouchType[], unit: 'x1000' },
  { bit: 0x010, label: 'Multi-Shot', short: 'Multi-shot', for: ['bow'] as PouchType[], unit: 'arrows' },
  { bit: 0x040, label: 'Quick Shot', short: 'Quick shot', for: ['bow'] as PouchType[], unit: 'x1000' },
  { bit: 0x080, label: 'Shield Surf Up', short: 'Surf', for: ['shield'] as PouchType[], unit: 'x1000' },
  { bit: 0x100, label: 'Shield Guard Up', short: 'Guard', for: ['shield'] as PouchType[], unit: 'guard' },
] as const

export const YELLOW_BIT = 0x80000000

export function modifierInfo(flag: number) {
  const bits = flag & 0x7fffffff
  return MODIFIERS.find((m) => m.bit === bits)
}

export function pouchCapacity(gd: GameData): number {
  return gd.length(NAMES.item, 16)
}

export function readPouch(gd: GameData): Pouch {
  const cap = pouchCapacity(gd)
  const items: PouchItem[] = []
  const nth: Record<PouchType, number> = { sword: 0, bow: 0, arrow: 0, shield: 0, armor: 0, material: 0, food: 0, key: 0 }
  for (let i = 0; i < cap; i++) {
    const actor = gd.getString(NAMES.item, 64, i)
    if (!actor) break // the game stops at the first empty slot
    const type = resolveItem(actor).type ?? 'key'
    const item: PouchItem = {
      actor,
      value: gd.getS32(NAMES.value, i),
      equipped: gd.getBool(NAMES.equip, i),
      type,
    }
    const mod = MOD_ARRAYS[type]
    if (mod && nth[type] < gd.length(mod.flag)) {
      item.mod = { flag: gd.getU32(mod.flag, nth[type]), value: gd.getS32(mod.value, nth[type]) }
    }
    if (type === 'food' && nth.food < gd.length(COOK.recover, 2)) {
      const f = nth.food
      item.cook = {
        recover: gd.getVec(COOK.recover, 2, f) as [number, number],
        effect: gd.getVec(COOK.effect, 2, f) as [number, number],
        extra: gd.getVec(COOK.extra, 2, f) as [number, number],
        materials: COOK.materials.map((m) => gd.getString(m, 64, f)) as CookData['materials'],
      }
    }
    nth[type]++
    items.push(item)
  }
  return { items }
}

export class PouchError extends Error {}

/** Groups items into the game's type order, keeping the player's order inside each group. */
export function sortPouch(items: readonly PouchItem[]): PouchItem[] {
  return POUCH_TYPES.flatMap((t) => items.filter((it) => it.type === t))
}

export function countByType(items: readonly PouchItem[]): Record<PouchType, number> {
  const c = { sword: 0, bow: 0, arrow: 0, shield: 0, armor: 0, material: 0, food: 0, key: 0 }
  for (const it of items) c[it.type]++
  return c
}

export function validatePouch(items: readonly PouchItem[]): string[] {
  const problems: string[] = []
  const counts = countByType(items)
  for (const t of POUCH_TYPES) {
    if (counts[t] > POUCH_CAPS[t]) problems.push(`Too many ${t} items: ${counts[t]} (max ${POUCH_CAPS[t]}).`)
  }
  for (const it of items) {
    if (!it.actor) problems.push('An item has no name.')
    if (new TextEncoder().encode(it.actor).length > 63) problems.push(`Item name too long: ${it.actor}`)
  }
  return problems
}

const EMPTY_COOK: CookData = { recover: [0, 0], effect: [-1, 0], extra: [0, 0], materials: ['', '', '', '', ''] }

/**
 * Writes the pouch back. Only rewrites what the game itself rewrites on save: every PorchItem
 * slot, plus the bonus/cook entries that are or were in use. Untouched filler stays byte-identical.
 */
export function writePouch(gd: GameData, pouch: Pouch): void {
  const items = sortPouch(pouch.items)
  const problems = validatePouch(items)
  if (problems.length) throw new PouchError(problems.join(' '))
  const cap = pouchCapacity(gd)
  if (items.length > cap) throw new PouchError(`Inventory has ${items.length} items but the save only holds ${cap}.`)

  const before = readPouch(gd)
  const prev = countByType(before.items)
  const now = countByType(items)

  for (let i = 0; i < cap; i++) {
    const it = items[i]
    gd.setString(NAMES.item, 64, it ? it.actor : '', i)
    gd.setS32(NAMES.value, it ? it.value : 0, i)
    gd.setBool(NAMES.equip, it ? it.equipped : false, i)
  }

  for (const type of ['sword', 'bow', 'shield'] as const) {
    const arr = MOD_ARRAYS[type]!
    const list = items.filter((it) => it.type === type)
    const len = gd.length(arr.flag)
    for (let n = 0; n < Math.min(len, Math.max(list.length, prev[type])); n++) {
      const m = list[n]?.mod ?? { flag: 0, value: 0 }
      gd.setU32(arr.flag, m.flag, n)
      gd.setS32(arr.value, m.value, n)
    }
  }

  const foods = items.filter((it) => it.type === 'food')
  const cookLen = gd.length(COOK.recover, 2)
  for (let n = 0; n < Math.min(cookLen, Math.max(foods.length, prev.food)); n++) {
    const c = foods[n]?.cook ?? EMPTY_COOK
    gd.setVec(COOK.recover, c.recover, n)
    gd.setVec(COOK.effect, c.effect, n)
    gd.setVec(COOK.extra, c.extra, n)
    COOK.materials.forEach((name, k) => gd.setString(name, 64, c.materials[k] ?? '', n))
  }

  // DungeonClearSealNum mirrors the Spirit Orb stack; keep them in step when the stack changes.
  const orbs = (list: readonly PouchItem[]) => list.find((i) => i.actor === 'Obj_DungeonClearSeal')?.value ?? 0
  if (orbs(items) !== orbs(before.items) && gd.has('DungeonClearSealNum')) {
    gd.setS32('DungeonClearSealNum', Math.min(124, Math.max(0, orbs(items))))
  }

  // Keep "ever obtained" bookkeeping consistent for anything the player now holds.
  for (const it of items) {
    const flag = `IsGet_${it.actor}`
    if (gd.has(flag)) gd.setBool(flag, true)
  }
  // Unlock a pouch tab if a section went from empty to used (tab order: weapon, bow+arrow, shield, armor, material, food, key).
  const TAB: Record<PouchType, number> = { sword: 0, bow: 1, arrow: 1, shield: 2, armor: 3, material: 4, food: 5, key: 6 }
  if (gd.has('IsOpenItemCategory')) {
    for (const t of POUCH_TYPES) {
      if (prev[t] === 0 && now[t] > 0 && TAB[t] < gd.length('IsOpenItemCategory')) gd.setBool('IsOpenItemCategory', true, TAB[t])
    }
  }
}

// ---- helpers used by the editor UI ------------------------------------------------------------

export function maxDurability(item: PouchItem): number | undefined {
  const base = catalogItem(item.actor)?.durability
  if (base === undefined) return undefined
  const bonus = item.mod && (item.mod.flag & 0x7fffffff) === 0x002 ? item.mod.value : 0
  return base + bonus
}

/** Default PouchItem for a newly added catalog item. */
export function newPouchItem(actor: string, count = 1): PouchItem {
  const r = resolveItem(actor)
  const type = r.type ?? 'key'
  const c = r.catalog
  switch (type) {
    case 'sword':
    case 'bow':
    case 'shield':
      return { actor, type, value: Math.max(1, c?.durability ?? 10) * 100, equipped: false, mod: { flag: 0, value: 0 } }
    case 'armor':
      return { actor, type, value: c?.dyeable ? 0 : -1, equipped: false }
    case 'food':
      return {
        actor,
        type,
        value: 1,
        equipped: false,
        cook: { recover: [4, 0], effect: [-1, 0], extra: [0, 0], materials: ['', '', '', '', ''] },
      }
    default:
      return { actor, type, value: Math.min(999, Math.max(1, count)), equipped: false }
  }
}

export const DYE_COLOURS = [
  'None', 'Blue', 'Red', 'Yellow', 'White', 'Black', 'Purple', 'Green',
  'Light Blue', 'Navy', 'Orange', 'Peach', 'Crimson', 'Light Yellow', 'Brown', 'Gray',
]

export const COOK_EFFECTS: { id: number; label: string; level: string }[] = [
  { id: -1, label: 'No effect', level: '' },
  { id: 2, label: 'Hearty (extra hearts)', level: 'Extra quarter hearts' },
  { id: 4, label: 'Chilly (heat resistance)', level: 'Level 1–3' },
  { id: 5, label: 'Spicy (cold resistance)', level: 'Level 1–3' },
  { id: 6, label: 'Electro (shock resistance)', level: 'Level 1–3' },
  { id: 10, label: 'Mighty (attack up)', level: 'Level 1–3' },
  { id: 11, label: 'Tough (defense up)', level: 'Level 1–3' },
  { id: 12, label: 'Sneaky (stealth up)', level: 'Level 1–3' },
  { id: 13, label: 'Hasty (speed up)', level: 'Level 1–3' },
  { id: 14, label: 'Energizing (restore stamina)', level: '1000 = 1 wheel' },
  { id: 15, label: 'Enduring (extra stamina)', level: '5 = 1 wheel' },
  { id: 16, label: 'Fireproof', level: 'Level 1–3' },
]
