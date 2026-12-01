import { crc32 } from '../lib/save/crc32'

/** Builds a minimal valid Switch save from named flags (each flag = list of raw u32 words). */
export function makeSave(flags: Record<string, number[]>, header = 0x4730): Uint8Array {
  const entries = Object.entries(flags)
    .map(([name, words]) => ({ hash: crc32(name), words }))
    .sort((a, b) => a.hash - b.hash)
  const n = entries.reduce((s, e) => s + e.words.length, 0)
  const buf = new Uint8Array(12 + n * 8 + 4)
  const v = new DataView(buf.buffer)
  v.setUint32(0, header, true)
  v.setUint32(4, 0xffffffff, true)
  v.setUint32(8, 1, true)
  let o = 12
  for (const e of entries) {
    for (const w of e.words) {
      v.setUint32(o, e.hash, true)
      v.setUint32(o + 4, w >>> 0, true)
      o += 8
    }
  }
  v.setUint32(o, 0xffffffff, true)
  return buf
}

export const f32 = (x: number) => {
  const b = new DataView(new ArrayBuffer(4))
  b.setFloat32(0, x, true)
  return b.getUint32(0, true)
}

export const fill = (n: number, w: number) => Array.from({ length: n }, () => w)
