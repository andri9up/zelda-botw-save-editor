import { GameData } from './gamedata'
import locationNames from '../../data/location-names.json'

const NAMES = locationNames as Record<string, string>

export function locationName(key: string): string {
  if (!key) return 'Unknown place'
  return NAMES[key] ?? NAMES[key.replace(/^MapArea_/, '')] ?? prettifyKey(key)
}

function prettifyKey(key: string): string {
  const m = /^Dungeon(\d{3})$/.exec(key)
  if (m) return `Shrine ${Number(m[1])}`
  return key
    .replace(/^MapArea_/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
}

/**
 * The game stores the console's *local* wall-clock time as if it were Unix seconds (verified: the
 * value equals the file's local modification time, not its UTC time). Re-read those wall-clock
 * fields in the browser's time zone to get a real instant.
 */
export function wallClockToEpoch(secs: number): number {
  const d = new Date(secs * 1000)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime()
}

/**
 * Picks the reading (local wall clock vs UTC) that agrees with the file's modification time.
 * Verified ports store local time; if a platform stores UTC the file time gives it away. When the
 * file time is unrelated (copied files), local time wins.
 */
export function pickSaveTime(c: Pick<CaptionInfo, 'savedAt' | 'savedAtUtc'>, fileMtime: number): number | null {
  if (c.savedAt === null || c.savedAtUtc === null) return c.savedAt
  const dWall = Math.abs(c.savedAt - fileMtime)
  const dUtc = Math.abs(c.savedAtUtc - fileMtime)
  return dUtc < dWall && dUtc < 36 * 3600_000 ? c.savedAtUtc : c.savedAt
}

export interface CaptionInfo {
  /** Real-world save time (Unix ms), or null if the caption has none. */
  savedAt: number | null
  /** The same value read as true UTC (some platforms may store UTC instead of local time). */
  savedAtUtc: number | null
  isAuto: boolean | null
  location: string
  district: string
  gameClear: boolean
  masterMode: boolean
  /** Length of the JPEG inside caption.jpg (the file is zero padded). */
  pictureSize: number
}

export function readCaption(bytes: Uint8Array): CaptionInfo {
  const c = GameData.parse(bytes, { kind: 'caption' })
  const lo = c.has('LastSaveTime_Lower') ? c.getU32('LastSaveTime_Lower') : 0
  const hi = c.has('LastSaveTime_Upper') ? c.getU32('LastSaveTime_Upper') : 0
  const secs = hi * 2 ** 32 + lo
  return {
    savedAt: secs > 0 ? wallClockToEpoch(secs) : null,
    savedAtUtc: secs > 0 ? secs * 1000 : null,
    isAuto: c.has('IsSaveByAuto') ? c.getBool('IsSaveByAuto') : null,
    location: locationName(c.tryString('SaveLocationName', 256)),
    district: locationName(c.tryString('SaveDistrictName', 256)),
    gameClear: c.tryBool('GameClear'),
    masterMode: c.tryBool('AoC_HardMode_Enabled'),
    pictureSize: c.tryS32('CaptionPictSize'),
  }
}

/** Trims the zero padding that the game adds after the JPEG in caption.jpg / pict_book files. */
export function trimJpeg(bytes: Uint8Array, size?: number): Uint8Array {
  if (size && size > 0 && size <= bytes.length) return bytes.subarray(0, size)
  for (let i = bytes.length - 2; i > 1; i--) if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) return bytes.subarray(0, i + 2)
  return bytes
}

export interface SlotStats {
  playTimeSec: number
  maxHearts: number
  stamina: number
  rupees: number
  beasts: number
  shrines: number
  koroks: number
  version: string
  editable: 'yes' | 'untested'
}

const BEAST_FLAGS = ['Clear_RemainsWater', 'Clear_RemainsWind', 'Clear_RemainsFire', 'Clear_RemainsElectric']

export function readSlotStats(gd: GameData): SlotStats {
  return {
    playTimeSec: gd.tryS32('PlayReport_PlayTime'),
    maxHearts: gd.tryS32('MaxHartValue', 12),
    stamina: gd.tryF32('StaminaMax', 1000),
    rupees: gd.tryS32('CurrentRupee'),
    beasts: BEAST_FLAGS.filter((f) => gd.tryBool(f)).length,
    shrines: gd.tryS32('DungeonClearCounter'),
    koroks: gd.tryS32('HiddenKorok_Number'),
    version: gd.version.label,
    editable: gd.version.verified ? 'yes' : 'untested',
  }
}

export function formatPlayTime(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${h} h ${String(m).padStart(2, '0')} m` : `${m} min`
}

export function formatRelative(ms: number, now = Date.now()): string {
  const diff = Math.max(0, now - ms) / 1000
  if (diff < 45) return 'just now'
  if (diff < 90) return '1 minute ago'
  const min = Math.round(diff / 60)
  if (min < 60) return `${min} minutes ago`
  const h = Math.round(min / 60)
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`
  const d = Math.round(h / 24)
  if (d < 30) return d === 1 ? 'yesterday' : `${d} days ago`
  const mo = Math.round(d / 30)
  if (mo < 12) return mo === 1 ? '1 month ago' : `${mo} months ago`
  const y = Math.round(mo / 12)
  return y === 1 ? '1 year ago' : `${y} years ago`
}

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
