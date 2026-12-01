import { describe, expect, it } from 'vitest'
import { crc32 } from './crc32'
import { GameData, SaveFormatError } from './gamedata'
import { makeSave, f32, fill } from '../../test/synthetic'
import { hasFixtures, readFixture } from '../../test/fixtures'

describe('crc32', () => {
  it('matches zlib', () => {
    expect(crc32('CurrentRupee')).toBe(0x23149bf8)
  })
})

describe('GameData (synthetic)', () => {
  const bytes = makeSave({
    CurrentRupee: [100],
    StaminaMax: [f32(1000)],
    PlayerSavePosMapName: fill(8, 0),
    PorchItem: fill(16 * 3, 0),
    MapApp_MapIconPos: fill(6, 0),
  })

  it('reads and writes scalars, strings and vectors in place', () => {
    const gd = GameData.parse(bytes)
    expect(gd.version.verified).toBe(false) // size differs from a real save
    expect(gd.getS32('CurrentRupee')).toBe(100)
    gd.setS32('CurrentRupee', 999999)
    expect(gd.getS32('CurrentRupee')).toBe(999999)
    expect(gd.getF32('StaminaMax')).toBe(1000)
    gd.setString('PlayerSavePosMapName', 32, 'G-2')
    expect(gd.getString('PlayerSavePosMapName', 32)).toBe('G-2')
    gd.setString('PorchItem', 64, 'Weapon_Sword_070', 2)
    expect(gd.getString('PorchItem', 64, 2)).toBe('Weapon_Sword_070')
    expect(gd.getString('PorchItem', 64, 1)).toBe('')
    gd.setVec('MapApp_MapIconPos', [1.5, -2, 3], 1)
    expect(gd.getVec('MapApp_MapIconPos', 3, 1)).toEqual([1.5, -2, 3])
    expect(gd.bytes.length).toBe(bytes.length)
    expect(bytes[16]).toBe(GameData.parse(bytes).bytes[16]) // original untouched
  })

  it('handles UTF-8 that spans chunks', () => {
    const gd = GameData.parse(bytes)
    gd.setString('PorchItem', 64, 'Épona ✨ ポニー', 0)
    expect(gd.getString('PorchItem', 64, 0)).toBe('Épona ✨ ポニー')
  })

  it('rejects strings that are too long', () => {
    const gd = GameData.parse(bytes)
    expect(() => gd.setString('PlayerSavePosMapName', 32, 'x'.repeat(32))).toThrow(RangeError)
  })

  it('detects Wii U saves', () => {
    const be = bytes.slice()
    const v = new DataView(be.buffer)
    v.setUint32(0, 0x4730, false)
    expect(() => GameData.parse(be)).toThrowError(expect.objectContaining({ kind: 'wiiu' }))
  })

  it('rejects junk and truncated files', () => {
    expect(() => GameData.parse(new Uint8Array(100))).toThrow(SaveFormatError)
    expect(() => GameData.parse(bytes.slice(0, bytes.length - 4))).toThrow(SaveFormatError)
  })
})

describe.skipIf(!hasFixtures)('GameData (real saves)', () => {
  it('parses all slots as verified 1.8/1.9 layout', () => {
    for (const s of ['0', '1', '2', '3', '4', '5']) {
      const gd = GameData.parse(readFixture(`${s}/game_data.sav`))
      expect(gd.version).toMatchObject({ header: 0x4730, verified: true })
    }
  })

  it('reads known values from slot 1', () => {
    const gd = GameData.parse(readFixture('1/game_data.sav'))
    expect(gd.getS32('CurrentRupee')).toBe(1454)
    expect(gd.getS32('MaxHartValue')).toBe(36)
    expect(gd.getF32('StaminaMax')).toBe(1800)
    expect(gd.length('PorchItem', 16)).toBe(420)
    expect(gd.getString('PlayerSavePosMapName', 32)).toBe('G-2')
  })
})
