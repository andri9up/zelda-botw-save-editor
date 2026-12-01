import rawItems from '../../data/items.json'

export type ItemCategory =
  | 'weapon'
  | 'bow'
  | 'arrow'
  | 'shield'
  | 'armor'
  | 'material'
  | 'food'
  | 'key'
  | 'rune'
  | 'other'

export interface CatalogItem {
  actor: string
  name: string
  category: ItemCategory
  durability?: number
  attack?: number
  guard?: number
  defense?: number
  weaponType?: 'oneHanded' | 'twoHanded' | 'spear' | 'bow' | 'shield'
  slot?: 'head' | 'upper' | 'lower'
  armorSet?: string
  upgradable?: boolean
  upgrades?: string[]
  dyeable?: boolean
  stackable?: boolean
  dlc?: 1 | 2
  pouch?: false
  horseGear?: boolean
  questOnly?: boolean
  unobtainable?: boolean
}

/** Pouch order the game enforces (decomp PauseMenuDataMgr): one list grouped by type. */
export const POUCH_TYPES = ['sword', 'bow', 'arrow', 'shield', 'armor', 'material', 'food', 'key'] as const
export type PouchType = (typeof POUCH_TYPES)[number]

/** Per-type caps (NumSwordsMax etc.). They add up to the 420 PorchItem slots. */
export const POUCH_CAPS: Record<PouchType, number> = {
  sword: 20,
  bow: 14,
  arrow: 6,
  shield: 20,
  armor: 100,
  material: 160,
  food: 60,
  key: 40,
}

export const POUCH_LABELS: Record<PouchType, string> = {
  sword: 'Weapons',
  bow: 'Bows',
  arrow: 'Arrows',
  shield: 'Shields',
  armor: 'Armor',
  material: 'Materials',
  food: 'Food',
  key: 'Key items',
}

export interface ResolvedItem {
  actor: string
  name: string
  type: PouchType | null
  catalog: CatalogItem | undefined
  /** For upgraded armor: the base (★0) catalog entry and this actor's tier 0..4. */
  base?: CatalogItem
  tier?: number
  known: boolean
}

export const CATALOG: CatalogItem[] = rawItems as CatalogItem[]

const byActor = new Map<string, CatalogItem>()
const armorTier = new Map<string, { base: CatalogItem; tier: number }>()
for (const item of CATALOG) {
  byActor.set(item.actor, item)
  if (item.category === 'armor') {
    armorTier.set(item.actor, { base: item, tier: 0 })
    item.upgrades?.forEach((a, i) => armorTier.set(a, { base: item, tier: i + 1 }))
  }
}

export function catalogItem(actor: string): CatalogItem | undefined {
  return byActor.get(actor)
}

function categoryToType(c: CatalogItem): PouchType | null {
  if (c.pouch === false) return null
  switch (c.category) {
    case 'weapon':
      return 'sword'
    case 'bow':
    case 'arrow':
    case 'shield':
    case 'armor':
    case 'material':
    case 'food':
    case 'key':
      return c.category
    default:
      return null
  }
}

/** Best-effort guess for actors missing from the catalog (mods, unknown versions). */
function guessType(actor: string): PouchType {
  if (/^Weapon_(Sword|Lsword|Spear)_/.test(actor)) return 'sword'
  if (/^Weapon_Bow_/.test(actor)) return 'bow'
  if (/Arrow/.test(actor)) return 'arrow'
  if (/^Weapon_Shield_/.test(actor)) return 'shield'
  if (/^Armor_/.test(actor)) return 'armor'
  if (/^Item_(Cook|Roast|Chilled|Boiled)/.test(actor)) return 'food'
  if (/^(Obj_|GameRomHorse|PlayerStole)/.test(actor)) return 'key'
  return 'material'
}

export function resolveItem(actor: string): ResolvedItem {
  const tier = armorTier.get(actor)
  if (tier) {
    const stars = tier.tier ? ' ' + '★'.repeat(tier.tier) : ''
    return {
      actor,
      name: tier.base.name + stars,
      type: 'armor',
      catalog: tier.base,
      base: tier.base,
      tier: tier.tier,
      known: true,
    }
  }
  const c = byActor.get(actor)
  if (c) return { actor, name: c.name, type: categoryToType(c), catalog: c, known: true }
  return { actor, name: actor, type: guessType(actor), catalog: undefined, known: false }
}

/** Every catalog item that can be put into a given pouch section. */
export function itemsForType(type: PouchType): CatalogItem[] {
  return CATALOG.filter((c) => categoryToType(c) === type && !c.questOnly && !c.unobtainable)
}
