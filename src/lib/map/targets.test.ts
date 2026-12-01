import { CATEGORIES, getTargets, noSaveTargets } from '../save/completion'
import { GameData } from '../save/gamedata'
import { hasFixtures, readFixture } from '../../test/fixtures'
import { MAP_CATEGORIES, allMapTargets, findMapTarget, targetsFromSave } from './targets'
import { inWorld } from './projection'

describe('map targets', () => {
  it('covers every category except the Compendium', () => {
    expect(MAP_CATEGORIES.map((c) => c.id)).toEqual(CATEGORIES.map((c) => c.id).filter((c) => c !== 'compendium'))
  })

  it('has unique ids across categories (deep links and hand ticks rely on it)', () => {
    const ids = allMapTargets().map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('lists the same targets without a save as with one', () => {
    for (const c of MAP_CATEGORIES) {
      const a = noSaveTargets(c.id)
      expect(a.every((t) => !t.done)).toBe(true)
      expect(a.length).toBe(getTargets({ has: () => true, getU32: () => 1, tryS32: () => 1 }, c.id).length)
    }
    expect(findMapTarget('Location_Kakariko')?.name).toBe('Kakariko Village')
  })

  it('places every positioned target inside the map', () => {
    const outside = allMapTargets().filter((t) => t.x !== undefined && !inWorld({ x: t.x, z: t.z! }))
    expect(outside).toEqual([])
  })

  it.skipIf(!hasFixtures)('reads done states from a real save (slot 1)', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    const ts = targetsFromSave(gd)
    expect(ts.map((t) => t.id)).toEqual(allMapTargets().map((t) => t.id))
    expect(ts.filter((t) => t.category === 'koroks' && t.done).length).toBe(14)
    expect(ts.find((t) => t.id === 'MapTower_07')!.done).toBe(true)
  })
})
