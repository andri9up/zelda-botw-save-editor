const TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

const encoder = new TextEncoder()
const cache = new Map<string, number>()

/** Standard zlib CRC-32. BotW keys every save flag by crc32(flagName). */
export function crc32(name: string): number {
  const hit = cache.get(name)
  if (hit !== undefined) return hit
  const bytes = encoder.encode(name)
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  const h = (c ^ 0xffffffff) >>> 0
  cache.set(name, h)
  return h
}
