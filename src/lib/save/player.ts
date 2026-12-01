import { GameData } from './gamedata'

/** Player stats, runes and horses. Flag names verified against real 1.8/1.9 saves. */

export interface PlayerStats {
  rupees: number
  mons: number
  /** Quarter hearts (4 = one heart). */
  maxHearts: number
  currentHearts: number
  /** 1000 = one stamina wheel. */
  stamina: number
  playTimeSec: number
  koroksFound: number
  weaponSlots: number
  bowSlots: number
  shieldSlots: number
  position: [number, number, number]
  mapType: string
  mapName: string
  /** Hours 0..24 */
  timeOfDay: number
  day: number
}

export const LIMITS = {
  rupees: 999_999,
  mons: 999_999,
  maxHeartsQuarters: 120, // 30 hearts
  minHeartsQuarters: 4,
  staminaMax: 3000,
  staminaMin: 1000,
  weaponSlots: [8, 20] as const,
  bowSlots: [5, 14] as const,
  shieldSlots: [4, 20] as const,
}

export function readPlayer(gd: GameData): PlayerStats {
  const pos = gd.has('PlayerSavePos') ? gd.getVec('PlayerSavePos', 3) : [0, 0, 0]
  return {
    rupees: gd.tryS32('CurrentRupee'),
    mons: gd.tryS32('CurrentMamo'),
    maxHearts: gd.tryS32('MaxHartValue', 12),
    currentHearts: gd.tryS32('CurrentHart', 12),
    stamina: gd.tryF32('StaminaMax', 1000),
    playTimeSec: gd.tryS32('PlayReport_PlayTime'),
    koroksFound: gd.tryS32('HiddenKorok_Number'),
    weaponSlots: gd.tryS32('WeaponPorchStockNum', 8),
    bowSlots: gd.tryS32('BowPorchStockNum', 5),
    shieldSlots: gd.tryS32('ShieldPorchStockNum', 4),
    position: [pos[0], pos[1], pos[2]],
    mapType: gd.tryString('PlayerSavePosMapType', 32),
    mapName: gd.tryString('PlayerSavePosMapName', 32),
    timeOfDay: gd.tryF32('WM_Time') / 15,
    day: gd.tryS32('WM_NumberOfDays'),
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)))

export function setRupees(gd: GameData, v: number) {
  gd.setS32('CurrentRupee', clamp(v, 0, LIMITS.rupees))
}

export function setMons(gd: GameData, v: number) {
  gd.setS32('CurrentMamo', clamp(v, 0, LIMITS.mons))
}

/** Sets max hearts (quarter hearts) and refills current hearts to the new max. */
export function setMaxHearts(gd: GameData, quarters: number) {
  const q = clamp(quarters, LIMITS.minHeartsQuarters, LIMITS.maxHeartsQuarters)
  gd.setS32('MaxHartValue', q)
  gd.setS32('CurrentHart', q)
}

export function setStamina(gd: GameData, v: number) {
  const s = clamp(v, LIMITS.staminaMin, LIMITS.staminaMax)
  gd.setF32('StaminaMax', s)
  if (gd.has('StaminaCurrentMax')) gd.setF32('StaminaCurrentMax', s)
}

export function setSlots(gd: GameData, kind: 'weapon' | 'bow' | 'shield', n: number) {
  const [lo, hi] = LIMITS[`${kind}Slots`]
  const flag = { weapon: 'WeaponPorchStockNum', bow: 'BowPorchStockNum', shield: 'ShieldPorchStockNum' }[kind]
  gd.setS32(flag, clamp(n, lo, hi))
}

// ---- runes ------------------------------------------------------------------------------------

export const RUNES = [
  { flag: 'IsGet_Obj_RemoteBomb', name: 'Remote Bomb' },
  { flag: 'IsGet_Obj_RemoteBombLv2', name: 'Remote Bomb +', requires: 'IsGet_Obj_RemoteBomb' },
  { flag: 'IsGet_Obj_Magnetglove', name: 'Magnesis' },
  { flag: 'IsGet_Obj_StopTimer', name: 'Stasis' },
  { flag: 'IsGet_Obj_StopTimerLv2', name: 'Stasis +', requires: 'IsGet_Obj_StopTimer' },
  { flag: 'IsGet_Obj_IceMaker', name: 'Cryonis' },
  { flag: 'IsGet_Obj_Camera', name: 'Camera' },
  { flag: 'IsGet_Obj_SheikSensor', name: 'Sheikah Sensor' },
  { flag: 'IsGet_Obj_SheikSensorLv2', name: 'Sheikah Sensor +', requires: 'IsGet_Obj_SheikSensor' },
  { flag: 'IsGet_Obj_Motorcycle', name: 'Master Cycle Zero', dlc: 2 },
] as const

// ---- horses -----------------------------------------------------------------------------------

export interface Horse {
  index: number
  actor: string
  name: string
  saddle: string
  bridle: string
  mane: string
  bond: number
}

export const HORSE_STABLE_SLOTS = 5

export const HORSE_TYPES: { actor: string; name: string; note?: string }[] = [
  { actor: 'GameRomHorse00L', name: 'Giant Horse' },
  { actor: 'GameRomHorseEpona', name: 'Epona' },
  { actor: 'GameRomHorseZelda', name: 'White Horse (royal)' },
  { actor: 'GameRomHorse00S', name: 'Donkey' },
  { actor: 'GameRomHorse17', name: 'Horse — fastest (17)' },
  { actor: 'GameRomHorse18', name: 'Horse — fastest (18)' },
  { actor: 'GameRomHorse20', name: 'Horse — fast, 5 spurs (20)' },
  { actor: 'GameRomHorse19', name: 'Horse — 5 spurs (19)' },
  ...Array.from({ length: 16 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0')
    return { actor: `GameRomHorse${n}`, name: `Horse coat ${n}` }
  }),
  { actor: 'GameRomHorse21', name: 'Monster horse (21)' },
  { actor: 'GameRomHorse22', name: 'Monster horse (22)' },
  { actor: 'GameRomHorse23', name: 'Monster horse (23)' },
]

export const HORSE_GEAR = [
  { id: '00', name: 'Stable' },
  { id: '01', name: "Traveler's" },
  { id: '02', name: 'Royal' },
  { id: '03', name: "Knight's" },
  { id: '04', name: 'Monster' },
  { id: '05', name: 'Extravagant' },
  { id: '10', name: 'Ancient (DLC 2)' },
]

export function horseTypeName(actor: string): string {
  return HORSE_TYPES.find((h) => h.actor === actor)?.name ?? actor
}

export function readHorses(gd: GameData): Horse[] {
  if (!gd.has('Horse_ActorName')) return []
  const out: Horse[] = []
  const n = Math.min(HORSE_STABLE_SLOTS, gd.length('Horse_ActorName', 16))
  for (let i = 0; i < n; i++) {
    const actor = gd.getString('Horse_ActorName', 64, i)
    if (!actor) continue
    out.push({
      index: i,
      actor,
      name: gd.getString('Horse_UserName', 64, i),
      saddle: gd.getString('Horse_SaddleName', 64, i),
      bridle: gd.getString('Horse_ReinsName', 64, i),
      mane: gd.getString('Horse_ManeName', 64, i),
      bond: gd.getF32('Horse_Familiarity', i),
    })
  }
  return out
}

export function writeHorse(gd: GameData, h: Horse) {
  gd.setString('Horse_UserName', 64, h.name, h.index)
  gd.setString('Horse_SaddleName', 64, h.saddle, h.index)
  gd.setString('Horse_ReinsName', 64, h.bridle, h.index)
  gd.setF32('Horse_Familiarity', Math.min(1, Math.max(0, h.bond)), h.index)
  if (h.actor !== gd.getString('Horse_ActorName', 64, h.index)) {
    gd.setString('Horse_ActorName', 64, h.actor, h.index)
    gd.setString('Horse_ManeName', 64, h.actor === 'GameRomHorse00L' ? 'Horse_Link_Mane_00L' : 'Horse_Link_Mane', h.index)
  }
}
