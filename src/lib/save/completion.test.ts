import { describe, expect, it } from 'vitest'
import { GameData } from './gamedata'
import { readCaption, trimJpeg, pickSaveTime } from './slot'
import { readIcons, stampBudget, removeIconSlots } from './stamps'
import {
  CATEGORIES, getTargets, progress, markDone, stampTargets, sortByDistance, linkWorldPosition,
  finishedStamped, editorStamps, unstampTargets,
} from './completion'
import { readPouch } from './inventory'
import { hasFixtures, readFixture } from '../../test/fixtures'

describe.skipIf(!hasFixtures)('caption.sav', () => {
  it('reads real save time, manual/auto and place', () => {
    const c = readCaption(readFixture('1/caption.sav'))
    const d = new Date(c.savedAt!)
    // stored as local wall-clock time: 09:17:13 on the player's clock, whatever the time zone
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([2026, 11, 29, 9, 17, 13])
    expect(c.isAuto).toBe(false)
    expect(c.location).toBe('Goron City')
    expect(readCaption(readFixture('0/caption.sav')).isAuto).toBe(true)
  })

  it('picks local vs UTC reading by the file time', () => {
    const c = readCaption(readFixture('1/caption.sav'))
    expect(pickSaveTime(c, c.savedAt! + 2000)).toBe(c.savedAt)
    if (c.savedAtUtc !== c.savedAt) expect(pickSaveTime(c, c.savedAtUtc! + 2000)).toBe(c.savedAtUtc)
    expect(pickSaveTime(c, 0)).toBe(c.savedAt) // unrelated file time: local wins
  })

  it('trims the padded thumbnail', () => {
    const c = readCaption(readFixture('0/caption.sav'))
    const jpg = trimJpeg(readFixture('0/caption.jpg'), c.pictureSize)
    expect(jpg.length).toBe(c.pictureSize)
    expect([jpg[0], jpg[1], jpg[jpg.length - 2], jpg[jpg.length - 1]]).toEqual([0xff, 0xd8, 0xff, 0xd9])
  })
})

describe.skipIf(!hasFixtures)('completion (slot 1)', () => {
  const load = () => GameData.parse(readFixture('1/game_data.sav'))

  it('matches the in-save counters', () => {
    const gd = load()
    expect(progress(getTargets(gd, 'koroks'))).toEqual({ done: 14, total: 900 })
    expect(progress(getTargets(gd, 'shrines'))).toEqual({ done: 30, total: 120 })
    expect(progress(getTargets(gd, 'towers'))).toEqual({ done: 8, total: 15 })
    expect(progress(getTargets(gd, 'locations'))).toEqual({ done: 66, total: 187 })
    expect(progress(getTargets(gd, 'beasts'))).toEqual({ done: 3, total: 4 })
    expect(progress(getTargets(gd, 'bosses')).total).toBe(84)
    expect(progress(getTargets(gd, 'sideQuests')).total).toBe(76)
    expect(progress(getTargets(gd, 'shrineQuests')).total).toBe(42)
    expect(progress(getTargets(gd, 'compendium')).total).toBe(385)
    for (const c of CATEGORIES) expect(getTargets(gd, c.id).length).toBeGreaterThan(0)
  })

  it('marks Koroks done like the game does', () => {
    const gd = load()
    const todo = getTargets(gd, 'koroks').filter((t) => !t.done).slice(0, 3)
    const seedsBefore = readPouch(gd).items.find((i) => i.actor === 'Obj_KorokNuts')!.value
    expect(markDone(gd, todo)).toBe(3)
    expect(gd.getS32('HiddenKorok_Number')).toBe(17)
    expect(readPouch(gd).items.find((i) => i.actor === 'Obj_KorokNuts')!.value).toBe(seedsBefore + 3)
    expect(progress(getTargets(gd, 'koroks')).done).toBe(17)
    // file is still structurally valid
    expect(() => GameData.parse(gd.bytes)).not.toThrow()
  })

  it('marks a shrine done with orb + counters', () => {
    const gd = load()
    const s = getTargets(gd, 'shrines').find((t) => !t.done && !t.dlc)!
    markDone(gd, [s])
    expect(gd.getS32('DungeonClearCounter')).toBe(31)
    expect(gd.getS32('DungeonClearSealNum')).toBe(3)
    expect(readPouch(gd).items.find((i) => i.actor === 'Obj_DungeonClearSeal')!.value).toBe(3)
  })

  it('never counts a target twice, even with a stale list', () => {
    const gd = load()
    const todo = getTargets(gd, 'koroks').filter((t) => !t.done).slice(0, 2)
    markDone(gd, todo)
    expect(markDone(gd, todo)).toBe(0) // same (now stale) targets again
    expect(gd.getS32('HiddenKorok_Number')).toBe(16)
  })

  it('does nothing for guide-only categories', () => {
    const gd = load()
    const before = gd.bytes.slice()
    expect(markDone(gd, getTargets(gd, 'sideQuests').filter((t) => !t.done))).toBe(0)
    expect(gd.bytes).toEqual(before)
  })
})

describe.skipIf(!hasFixtures)('map stamps (slot 1)', () => {
  const load = () => GameData.parse(readFixture('1/game_data.sav'))

  it('reads the current budget', () => {
    expect(stampBudget(load())).toEqual({ stamps: 44, pins: 4, used: 48, free: 56 })
  })

  it('stamps only unfinished targets, nearest first, without touching existing icons', () => {
    const gd = load()
    const before = readIcons(gd)
    const region = 'Eldin'
    const targets = sortByDistance(getTargets(gd, 'koroks').filter((t) => t.region === region), linkWorldPosition(gd), region)
    const placed = stampTargets(gd, targets, 'leaf')
    expect(placed).toBe(42) // every unfinished Eldin Korok
    const after = readIcons(gd)
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.slice(before.length).every((i) => i.icon === 34)).toBe(true)
    expect(stampBudget(gd).free).toBe(14)
    // idempotent: nothing more fits / nothing duplicated
    expect(stampTargets(gd, targets, 'leaf')).toBe(0)
  })

  it('finds stamps on finished targets and removes them, keeping slots packed', () => {
    const gd = load()
    // Stars from another editor sit a few metres off our coordinates: they are the player's, not ours.
    expect(editorStamps(gd).length).toBeLessThan(10)
    const ownBefore = readIcons(gd)
    const koroks = getTargets(gd, 'koroks').filter((t) => t.region === 'Eldin')
    stampTargets(gd, koroks, 'leaf')
    expect(editorStamps(gd).length).toBeGreaterThanOrEqual(42)
    // pretend the player found 5 of the stamped Koroks
    markDone(gd, koroks.filter((t) => !t.done).slice(0, 5))
    const finished = finishedStamped(gd)
    expect(finished.filter((t) => t.category === 'koroks')).toHaveLength(5)
    const removed = unstampTargets(gd, finished)
    expect(removed).toBe(finished.length)
    const icons = readIcons(gd)
    expect(icons.map((i) => i.slot)).toEqual(icons.map((_, i) => i))
    expect(icons.filter((i) => i.icon >= 37).length).toBe(4) // pins untouched
    for (const own of ownBefore.filter((i) => i.icon !== 31 && i.icon !== 32)) expect(icons).toContainEqual({ ...own, slot: expect.any(Number) })
  })

  it('removes specific slots and repacks', () => {
    const gd = load()
    removeIconSlots(gd, [0, 1])
    expect(readIcons(gd).length).toBe(46)
    expect(gd.getS32('MapApp_MapIconNo', 46)).toBe(-1)
    expect(gd.getVec('MapApp_MapIconPos', 3, 47)).toEqual([-100000, 0, 0])
  })
})
