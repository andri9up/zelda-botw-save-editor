import { describe, expect, it } from 'vitest'
import { CATALOG, catalogItem } from './items'
import { catalogStats, heartsText, rowStats, setPieces } from './itemStats'
import iconList from '../../data/item-icons.json'
import type { CookData } from '../save/inventory'

const item = (actor: string) => {
  const c = catalogItem(actor)
  if (!c) throw new Error(`missing ${actor}`)
  return c
}

describe('item stats data (scripts/build-item-stats.mjs)', () => {
  it('has weapon attack, durability and description', () => {
    const sword = item('Weapon_Sword_001')
    expect(sword).toMatchObject({ name: "Traveler's Sword", attack: 5, durability: 20, weaponType: 'oneHanded' })
    expect(sword.desc).toBe(
      "A very common sword often kept by travelers to fend off small beasts. It's fairly durable but a bit unreliable against monsters.",
    )
    expect(sword.desc).not.toMatch(/\n/)
    expect(sword.sellPrice).toBeUndefined() // CannotSell
  })

  it('has armor defense per upgrade tier and effects', () => {
    const hood = item('Armor_001_Head')
    expect(hood.upgrades).toHaveLength(4)
    expect(hood.defenseByTier).toEqual([3, 5, 8, 12, 20])
    expect(hood.defense).toBe(hood.defenseByTier![0])
    expect(item('Armor_006_Upper').effect).toEqual(['Swim Speed Up']) // Zora Armor
    for (const c of CATALOG.filter((x) => x.category === 'armor')) {
      expect(c.defenseByTier).toHaveLength(1 + (c.upgrades?.length ?? 0))
    }
  })

  it('has material hearts and cooking effects', () => {
    expect(item('Item_Fruit_A')).toMatchObject({ name: 'Apple', hp: 2 })
    expect(item('Item_Fruit_I')).toMatchObject({ name: 'Spicy Pepper', hp: 2, cookEffect: 'Spicy', cookPotency: 1, sellPrice: 3 })
    expect(item('Item_Fruit_D')).toMatchObject({ name: 'Hearty Durian', hp: 12, cookEffect: 'Hearty', cookPotency: 16 })
  })

  it('has bow traits and weapon elements only where the game applies them', () => {
    expect(item('Weapon_Bow_009')).toMatchObject({ name: 'Lynel Bow', multishot: 3 })
    expect(item('Weapon_Bow_017').multishot).toBeUndefined() // Falcon Bow: lead-shot count unused
    expect(item('Weapon_Bow_040')).toMatchObject({ name: 'Duplex Bow', rapidFire: 2 })
    expect(item('Weapon_Bow_015')).toMatchObject({ name: 'Golden Bow', zoom: true })
    expect(item('Weapon_Sword_033')).toMatchObject({ name: 'Flameblade', element: 'fire' })
    expect(item('Weapon_Lsword_004').element).toBeUndefined() // Boko Bat burns but is not elemental
  })

  it('keeps the catalog size and gives most pouch items a picture', () => {
    expect(CATALOG).toHaveLength(681)
    const icons = new Set(iconList)
    const pouch = CATALOG.filter((c) => c.pouch !== false && c.category !== 'key')
    expect(pouch.filter((c) => !icons.has(c.actor))).toEqual([])
  })
})

describe('stat text', () => {
  it('formats hearts with fractions', () => {
    expect(heartsText(2)).toBe('½ heart')
    expect(heartsText(4)).toBe('1 heart')
    expect(heartsText(7)).toBe('1¾ hearts')
    expect(heartsText(12)).toBe('3 hearts')
  })

  it('describes a weapon in an inventory row with its own durability and bonus', () => {
    expect(rowStats({ actor: 'Weapon_Sword_001', type: 'sword', value: 1300, equipped: false, mod: { flag: 0, value: 0 } })).toEqual([
      'One-handed',
      'Attack 5',
      'Durability 13/20',
    ])
    expect(rowStats({ actor: 'Weapon_Sword_001', type: 'sword', value: 2000, equipped: false, mod: { flag: 1, value: 10 } })).toContain(
      'Attack 15',
    )
  })

  it('uses the upgrade tier for armor defense', () => {
    expect(rowStats({ actor: 'Armor_003_Head', type: 'armor', value: 0, equipped: false })).toEqual(['Defense 8'])
  })

  it('describes materials and leaves cooked dishes to their own data', () => {
    expect(rowStats({ actor: 'Item_Fruit_D', type: 'material', value: 3, equipped: false })).toEqual(['Restores 3 hearts', 'Hearty'])
    const dish: CookData = { recover: [8, 0], effect: [-1, 0], extra: [0, 0], materials: ['', '', '', '', ''] }
    expect(rowStats({ actor: 'Item_Cook_A_01', type: 'food', value: 1, equipped: false, cook: dish })).toEqual([])
  })

  it('gives richer catalog stats for the Add dialog', () => {
    expect(catalogStats(item('Armor_001_Head'))).toEqual(['Defense 3 (20 at ★4)', 'Sells for 15 rupees'])
    expect(catalogStats(item('Item_Fruit_D'))).toEqual([
      'Restores 3 hearts',
      'Cooks into Hearty food (+4 extra hearts)',
      'Sells for 15 rupees',
    ])
    expect(catalogStats(item('Weapon_Bow_009'))).toEqual(['Attack 10', 'Durability 30', '3-arrow spread'])
    expect(setPieces(item('Armor_001_Head'))).toEqual(expect.arrayContaining(['Hylian Tunic', 'Hylian Trousers']))
    expect(setPieces(item('Armor_001_Head'))).toHaveLength(2)
    expect(setPieces(item('Armor_021_Head'))).toEqual([]) // Ancient series also holds the Divine Beast helms
  })
})
