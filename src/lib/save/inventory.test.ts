import { describe, expect, it } from 'vitest'
import { GameData } from './gamedata'
import { readPouch, writePouch, newPouchItem, countByType, PouchError } from './inventory'
import { hasFixtures, readFixture } from '../../test/fixtures'

const FILES = ['0/game_data.sav', '1/game_data.sav', '2/game_data.sav', '3/game_data.sav', '4/game_data.sav', '5/game_data.sav', '0/game_data_bak.sav', '1/game_data_bank.sav']

describe.skipIf(!hasFixtures)('inventory (real saves)', () => {
  it.each(FILES)('round-trips %s byte-identically', (file) => {
    const original = readFixture(file)
    const gd = GameData.parse(original)
    writePouch(gd, readPouch(gd))
    const diff = gd.bytes.findIndex((b, i) => b !== original[i])
    expect(diff).toBe(-1)
  })

  it('decodes slot 1 with bonuses and cook data attached', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const { items } = readPouch(gd)
    expect(items).toHaveLength(174)
    expect(countByType(items)).toMatchObject({ sword: 10, bow: 7, arrow: 6, shield: 1, armor: 17, food: 37, key: 7 })
    const torch = items[9]
    expect(torch.actor).toBe('Weapon_Sword_043')
    expect(torch.mod).toEqual({ flag: 0x80000008, value: 1527 })
    const skewer = items.find((i) => i.type === 'food')!
    expect(skewer.cook?.recover).toEqual([40, 0])
    expect(skewer.cook?.extra).toEqual([120, 0])
  })

  it('keeps bonuses with their weapon when a weapon is removed', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const pouch = readPouch(gd)
    pouch.items.splice(0, 1) // drop the first sword
    writePouch(gd, pouch)
    const after = readPouch(gd).items
    const torch = after.find((i) => i.actor === 'Weapon_Sword_043')!
    expect(torch.mod).toEqual({ flag: 0x80000008, value: 1527 })
    expect(after.filter((i) => i.type === 'sword')).toHaveLength(9)
    // freed bonus entry is cleared
    expect(gd.getU32('PorchSword_FlagSp', 9)).toBe(0)
  })

  it('keeps recipes with their dish when food is removed and inserts new items in the right group', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const pouch = readPouch(gd)
    const foods = pouch.items.filter((i) => i.type === 'food')
    const second = foods[1]
    pouch.items.splice(pouch.items.indexOf(foods[0]), 1)
    pouch.items.push(newPouchItem('Weapon_Sword_001'))
    pouch.items.push(newPouchItem('Item_Fruit_A', 50))
    writePouch(gd, pouch)
    const after = readPouch(gd).items
    expect(after.filter((i) => i.type === 'food')[0].cook).toEqual(second.cook)
    const idxSword = after.findIndex((i) => i.actor === 'Weapon_Sword_001')
    expect(after[idxSword - 1].type).toBe('sword')
    expect(after[idxSword + 1].type).toBe('bow')
    expect(after.find((i) => i.actor === 'Item_Fruit_A')?.value).toBe(50)
    expect(gd.getBool('IsGet_Weapon_Sword_001')).toBe(true)
    // last food's old cook entry got cleared to the game's empty pattern
    expect(gd.getVec('CookEffect0', 2, 36)).toEqual([-1, 0])
  })

  it('keeps DungeonClearSealNum in step with the Spirit Orb stack', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const pouch = readPouch(gd)
    pouch.items.find((i) => i.actor === 'Obj_DungeonClearSeal')!.value = 40
    writePouch(gd, pouch)
    expect(gd.getS32('DungeonClearSealNum')).toBe(40)
  })

  it('refuses to exceed category caps', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const pouch = readPouch(gd)
    for (let i = 0; i < 20; i++) pouch.items.push(newPouchItem('Weapon_Sword_001'))
    expect(() => writePouch(gd, pouch)).toThrow(PouchError)
  })
})
