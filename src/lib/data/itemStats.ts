import { CATALOG, resolveItem, type CatalogItem } from './items'
import { maxDurability, modifierInfo, type PouchItem } from '../save/inventory'

/** Plain-text stat snippets for players. The UI joins them with " · ". */

const WEAPON_TYPE: Partial<Record<NonNullable<CatalogItem['weaponType']>, string>> = {
  oneHanded: 'One-handed',
  twoHanded: 'Two-handed',
  spear: 'Spear',
}

const ELEMENT: Record<NonNullable<CatalogItem['element']>, string> = {
  fire: 'Fire',
  ice: 'Ice',
  electric: 'Electric',
}

const FRACTION = ['', '¼', '½', '¾']

/** Quarter hearts → "½ heart", "1 heart", "1¾ hearts". */
export function heartsText(quarters: number): string {
  const q = Math.max(0, Math.round(quarters))
  const whole = Math.floor(q / 4)
  const frac = FRACTION[q % 4]
  const n = whole ? `${whole}${frac}` : frac || '0'
  return `${n} ${q > 0 && q <= 4 ? 'heart' : 'hearts'}`
}

function cookText(c: CatalogItem): string | undefined {
  if (!c.cookEffect) return undefined
  if (c.cookEffect === 'Hearty' && c.cookPotency) return `Cooks into Hearty food (+${heartsText(c.cookPotency).replace(' heart', ' extra heart')})`
  return `Cooks into ${c.cookEffect} food${c.cookPotency ? ` (potency ${c.cookPotency})` : ''}`
}

function bowTraits(c: CatalogItem): string[] {
  const out: string[] = []
  if (c.multishot) out.push(`${c.multishot}-arrow spread`)
  if (c.rapidFire) out.push(`${c.rapidFire} arrows at once`)
  if (c.zoom) out.push('Zoom')
  return out
}

/** Short stats for an inventory row, using the item's own durability, bonus and upgrade level. */
export function rowStats(item: PouchItem): string[] {
  const r = resolveItem(item.actor)
  const c = r.catalog
  if (!c) return []
  const out: string[] = []
  const bonus = item.mod ? modifierInfo(item.mod.flag) : undefined
  const plus = (unit: string) => (bonus?.unit === unit ? (item.mod?.value ?? 0) : 0)
  switch (item.type) {
    case 'sword':
    case 'bow':
    case 'shield': {
      const wt = c.weaponType && WEAPON_TYPE[c.weaponType]
      if (wt) out.push(wt)
      if (c.element) out.push(ELEMENT[c.element])
      if (c.attack !== undefined) out.push(`Attack ${c.attack + plus('attack')}`)
      if (c.guard !== undefined) out.push(`Guard ${c.guard + plus('guard')}`)
      const max = maxDurability(item)
      if (max !== undefined) out.push(`Durability ${Math.round(item.value / 100)}/${max}`)
      out.push(...bowTraits(c))
      break
    }
    case 'armor': {
      const def = c.defenseByTier?.[r.tier ?? 0] ?? c.defense
      if (def !== undefined) out.push(`Defense ${def}`)
      if (c.effect) out.push(...c.effect)
      break
    }
    case 'food':
      // Cooked dishes keep their own hearts and effect in the save; the row's controls show those.
      if (item.cook && !c.stackable) break
      if (c.hp) out.push(`Restores ${heartsText(c.hp)}`)
      if (c.cookEffect) out.push(c.cookEffect)
      break
    default:
      if (c.hp) out.push(`Restores ${heartsText(c.hp)}`)
      if (c.cookEffect) out.push(c.cookEffect)
  }
  return out
}

/**
 * Other pieces of the same armor series (the game's SeriesType), by name. Only for series with at most
 * one piece per body slot: "Ancient" also holds the four Divine Beast helms, which are not a set.
 */
export function setPieces(c: CatalogItem): string[] {
  if (c.category !== 'armor' || !c.armorSet) return []
  const bySlot = new Map<string, Set<string>>()
  for (const o of CATALOG) {
    if (o.category !== 'armor' || o.armorSet !== c.armorSet || !o.slot) continue
    if (!bySlot.has(o.slot)) bySlot.set(o.slot, new Set())
    bySlot.get(o.slot)!.add(o.name)
  }
  if ([...bySlot.values()].some((names) => names.size > 1)) return []
  return [...bySlot.values()].flatMap((names) => [...names]).filter((n) => n !== c.name)
}

/** Stats for choosing an item in the Add dialog (catalog values, no save state). */
export function catalogStats(c: CatalogItem): string[] {
  const out: string[] = []
  switch (c.category) {
    case 'weapon':
    case 'bow':
    case 'shield': {
      const wt = c.weaponType && WEAPON_TYPE[c.weaponType]
      if (wt) out.push(wt)
      if (c.element) out.push(ELEMENT[c.element])
      if (c.attack !== undefined) out.push(`Attack ${c.attack}`)
      if (c.guard !== undefined) out.push(`Guard ${c.guard}`)
      if (c.durability !== undefined) out.push(`Durability ${c.durability}`)
      out.push(...bowTraits(c))
      break
    }
    case 'armor': {
      const tiers = c.defenseByTier ?? (c.defense !== undefined ? [c.defense] : [])
      if (tiers.length > 1) out.push(`Defense ${tiers[0]} (${tiers[tiers.length - 1]} at ★${tiers.length - 1})`)
      else if (tiers.length) out.push(`Defense ${tiers[0]}`)
      if (c.effect) out.push(...c.effect)
      break
    }
    default: {
      if (c.hp) out.push(`Restores ${heartsText(c.hp)}`)
      const cook = cookText(c)
      if (cook) out.push(cook)
    }
  }
  if (c.sellPrice) out.push(`Sells for ${c.sellPrice} ${c.sellPrice === 1 ? 'rupee' : 'rupees'}`)
  return out
}
