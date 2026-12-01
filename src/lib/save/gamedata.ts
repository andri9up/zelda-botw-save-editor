import { crc32 } from './crc32'

/**
 * BotW Switch save container (game_data.sav, caption.sav, option.sav).
 *
 *   0x00 u32 version header, 0x04 u32 0xFFFFFFFF, 0x08 u32 1,
 *   then N × { u32 crc32(flagName), u32 value } sorted by hash, then u32 0xFFFFFFFF footer.
 *
 * Arrays and multi-word values repeat the same hash for every u32. The layout is fixed per
 * game version, so editing only ever overwrites values in place. Never insert or remove.
 */

export interface VersionInfo {
  header: number
  label: string
  /** Layout matched against real saves. Other known versions are editable with a warning. */
  verified: boolean
}

const VERSIONS: Record<number, { label: string; size?: number }> = {
  0x24e2: { label: '1.0.0', size: 896_976 },
  0x24ee: { label: '1.1.0', size: 897_160 },
  0x2588: { label: '1.2.0', size: 897_112 },
  0x29c0: { label: '1.3.0', size: 907_824 },
  0x2a46: { label: '1.3.1', size: 907_824 },
  0x2f8e: { label: 'Kiosk demo', size: 916_576 },
  0x3ef8: { label: '1.3.3', size: 1_020_648 },
  0x3ef9: { label: '1.3.4', size: 1_020_648 },
  0x471a: { label: '1.4.x', size: 1_027_208 },
  0x471b: { label: '1.5.0' },
  0x471e: { label: '1.6.0', size: 1_027_216 },
  0x0f423d: { label: '1.6.0 (variant)', size: 1_027_216 },
  0x0f423e: { label: '1.6.0 (variant)', size: 1_027_216 },
  0x0f423f: { label: '1.6.0 (variant)', size: 1_027_216 },
  0x4730: { label: '1.8 / 1.9', size: 1_027_248 },
}

const VERIFIED_HEADER = 0x4730
const VERIFIED_SIZE = 1_027_248

export type SaveErrorKind = 'too-small' | 'wiiu' | 'unknown-version' | 'corrupt'

export class SaveFormatError extends Error {
  readonly kind: SaveErrorKind
  constructor(kind: SaveErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = 'SaveFormatError'
  }
}

interface Run {
  /** Byte offset of the first entry of this flag. */
  offset: number
  /** Number of u32 entries carrying this hash. */
  count: number
}

export type StringSize = 32 | 64 | 256

const decoder = new TextDecoder('utf-8', { fatal: false })
const encoder = new TextEncoder()

export class GameData {
  readonly bytes: Uint8Array
  readonly version: VersionInfo
  private readonly view: DataView
  private readonly index: Map<number, Run>

  private constructor(bytes: Uint8Array, version: VersionInfo, index: Map<number, Run>) {
    this.bytes = bytes
    this.version = version
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.index = index
  }

  /** Parses a copy of `input`; the original buffer is never touched. */
  static parse(input: Uint8Array, opts: { kind?: 'game_data' | 'caption' } = {}): GameData {
    const bytes = input.slice()
    if (bytes.byteLength < 0x14) throw new SaveFormatError('too-small', 'File is too small to be a BotW save.')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const headerLE = view.getUint32(0, true)
    const markerLE = view.getUint32(4, true)
    const headerBE = view.getUint32(0, false)
    if (markerLE === 0xffffffff && !(headerLE in VERSIONS) && headerBE in VERSIONS) {
      throw new SaveFormatError('wiiu', 'This is a Wii U / Cemu save. Only Nintendo Switch saves are supported.')
    }
    if (markerLE !== 0xffffffff || !(headerLE in VERSIONS)) {
      throw new SaveFormatError('unknown-version', 'Not a recognised Breath of the Wild Switch save file.')
    }
    if ((bytes.byteLength - 12) % 8 !== 4 || view.getUint32(bytes.byteLength - 4, true) !== 0xffffffff) {
      throw new SaveFormatError('corrupt', 'Save file is truncated or damaged (bad footer).')
    }
    const index = new Map<number, Run>()
    const end = bytes.byteLength - 4
    let prev = -1
    for (let o = 12; o < end; o += 8) {
      const h = view.getUint32(o, true)
      if (h === prev) {
        index.get(h)!.count++
        continue
      }
      if (h < prev) throw new SaveFormatError('corrupt', 'Save file entries are out of order (damaged file).')
      if (index.has(h)) throw new SaveFormatError('corrupt', 'Save file has duplicate entries (damaged file).')
      index.set(h, { offset: o, count: 1 })
      prev = h
    }
    const known = VERSIONS[headerLE]
    const verified =
      opts.kind === 'caption'
        ? headerLE === VERIFIED_HEADER
        : headerLE === VERIFIED_HEADER && bytes.byteLength === VERIFIED_SIZE
    return new GameData(bytes, { header: headerLE, label: known.label, verified }, index)
  }

  clone(): GameData {
    return GameData.parse(this.bytes)
  }

  has(name: string): boolean {
    return this.index.has(crc32(name))
  }

  /** Number of u32 entries for `name` (0 when the flag is absent). */
  entries(name: string): number {
    return this.index.get(crc32(name))?.count ?? 0
  }

  /** Number of array elements when each element uses `wordsPerValue` u32 entries. */
  length(name: string, wordsPerValue = 1): number {
    return Math.floor(this.entries(name) / wordsPerValue)
  }

  private slot(name: string, words: number, i: number): number {
    const run = this.index.get(crc32(name))
    if (!run) throw new MissingFlagError(name)
    if (i < 0 || (i + 1) * words > run.count) throw new RangeError(`${name}[${i}] is out of range`)
    return run.offset + i * words * 8 + 4
  }

  private u32At(valueOffset: number, word: number): number {
    return this.view.getUint32(valueOffset + word * 8, true)
  }

  // ---- readers -----------------------------------------------------------------------------

  getU32(name: string, i = 0): number {
    return this.u32At(this.slot(name, 1, i), 0)
  }

  getS32(name: string, i = 0): number {
    return this.view.getInt32(this.slot(name, 1, i), true)
  }

  getBool(name: string, i = 0): boolean {
    return this.getU32(name, i) !== 0
  }

  getF32(name: string, i = 0): number {
    return this.view.getFloat32(this.slot(name, 1, i), true)
  }

  getVec(name: string, dims: 2 | 3, i = 0): number[] {
    const base = this.slot(name, dims, i)
    const out: number[] = []
    for (let d = 0; d < dims; d++) out.push(this.view.getFloat32(base + d * 8, true))
    return out
  }

  getString(name: string, size: StringSize, i = 0): string {
    const words = size / 4
    const base = this.slot(name, words, i)
    const raw = new Uint8Array(size)
    for (let w = 0; w < words; w++) raw.set(this.bytes.subarray(base + w * 8, base + w * 8 + 4), w * 4)
    const nul = raw.indexOf(0)
    return decoder.decode(nul === -1 ? raw : raw.subarray(0, nul))
  }

  // ---- writers -----------------------------------------------------------------------------

  setU32(name: string, value: number, i = 0): void {
    this.view.setUint32(this.slot(name, 1, i), value >>> 0, true)
  }

  setS32(name: string, value: number, i = 0): void {
    const v = Math.trunc(value)
    if (v < -0x80000000 || v > 0x7fffffff) throw new RangeError(`${name}: ${value} does not fit in s32`)
    this.view.setInt32(this.slot(name, 1, i), v, true)
  }

  setBool(name: string, value: boolean, i = 0): void {
    this.setU32(name, value ? 1 : 0, i)
  }

  setF32(name: string, value: number, i = 0): void {
    this.view.setFloat32(this.slot(name, 1, i), value, true)
  }

  setVec(name: string, value: readonly number[], i = 0): void {
    const dims = value.length
    const base = this.slot(name, dims, i)
    for (let d = 0; d < dims; d++) this.view.setFloat32(base + d * 8, value[d], true)
  }

  setString(name: string, size: StringSize, value: string, i = 0): void {
    const words = size / 4
    const base = this.slot(name, words, i)
    const enc = encoder.encode(value)
    if (enc.length > size - 1) throw new RangeError(`${name}: "${value}" is longer than ${size - 1} bytes`)
    const raw = new Uint8Array(size)
    raw.set(enc)
    for (let w = 0; w < words; w++) this.bytes.set(raw.subarray(w * 4, w * 4 + 4), base + w * 8)
  }

  // ---- safe helpers --------------------------------------------------------------------------

  /** Reads with a fallback when the flag does not exist in this version. */
  tryS32(name: string, fallback = 0, i = 0): number {
    return this.has(name) ? this.getS32(name, i) : fallback
  }

  tryBool(name: string, fallback = false, i = 0): boolean {
    return this.has(name) ? this.getBool(name, i) : fallback
  }

  tryF32(name: string, fallback = 0, i = 0): number {
    return this.has(name) ? this.getF32(name, i) : fallback
  }

  tryString(name: string, size: StringSize, fallback = '', i = 0): string {
    return this.has(name) ? this.getString(name, size, i) : fallback
  }

  /** Byte-level comparison, used to show "unsaved changes". */
  equals(other: GameData): boolean {
    const a = this.bytes
    const b = other.bytes
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
    return true
  }
}

export class MissingFlagError extends Error {
  readonly flag: string
  constructor(flag: string) {
    super(`This save has no "${flag}" entry (unsupported game version?)`)
    this.flag = flag
    this.name = 'MissingFlagError'
  }
}
