// Downloads the Hyrule map tiles that objmap.zeldamods.org serves and writes them as WebP to
// public/map/{z}/{x}/{y}.webp. Only the tile images are fetched; no objmap code is used.
//
// Usage: node scripts/build-map-tiles.mjs [--max-zoom 6] [--min-zoom 0] [--quality 80]
//                                         [--concurrency 4] [--cache <dir>] [--force]
//
// - Source PNGs are cached (default node_modules/.cache/botw-maptex) so re-encoding at another
//   quality does not hit the server again.
// - Existing output files are skipped unless --force.
// - A 404 means "no tile there" (the grid's right/bottom edge); it is not retried.
//
// Grid: at zoom z the whole map (world X -6000..6000, Z -5000..5000, 12000 x 10000 m) is
// 187.5 * 2^z by 156.25 * 2^z pixels, cut into 256 px tiles. Keep in sync with
// src/lib/map/projection.ts (MAP_PX_W / MAP_PX_H / TILE_SIZE).
//
// Size budget (25 MB): z0-z6 is 2,524 tiles; at quality 80 that is 11.0 MB (8.2 MB at 70).
// z6 = 1 m per pixel, enough to read the terrain around a Korok. z7 (0.5 m per pixel) would add
// ~7,400 tiles (~26 MB more), so the map shows zoom 7-8 by upscaling z6.
import sharp from 'sharp'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const SOURCE = 'https://objmap.zeldamods.org/game_files/maptex'
const TILE_SIZE = 256
const MAP_PX_W = 187.5
const MAP_PX_H = 156.25

const args = process.argv.slice(2)
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? def : args[i + 1]
}
const minZoom = Number(opt('min-zoom', 0))
const maxZoom = Number(opt('max-zoom', 6))
const quality = Number(opt('quality', 80))
const concurrency = Number(opt('concurrency', 4))
const cacheDir = opt('cache', join(process.cwd(), 'node_modules', '.cache', 'botw-maptex'))
const force = args.includes('--force')
const outDir = join(process.cwd(), 'public', 'map')

const exists = (p) => stat(p).then(() => true, () => false)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function tileRange(z) {
  return { nx: Math.ceil((MAP_PX_W * 2 ** z) / TILE_SIZE), ny: Math.ceil((MAP_PX_H * 2 ** z) / TILE_SIZE) }
}

/** Source bytes from the cache or the server. null = the server has no tile there (404). */
async function source(z, x, y) {
  const cached = join(cacheDir, `${z}`, `${x}`, `${y}.img`)
  const missing = `${cached}.404`
  if (await exists(cached)) return readFile(cached)
  if (await exists(missing)) return null
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${SOURCE}/${z}/${x}/${y}.png`, { headers: { 'User-Agent': 'map-tile-fetch/1.0' } })
      if (res.status === 404) {
        await mkdir(dirname(missing), { recursive: true })
        await writeFile(missing, '')
        return null
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const bytes = Buffer.from(await res.arrayBuffer())
      await mkdir(dirname(cached), { recursive: true })
      await writeFile(cached, bytes)
      return bytes
    } catch (e) {
      if (attempt >= 4) throw new Error(`${z}/${x}/${y}: ${e.message}`)
      await sleep(500 * 2 ** attempt)
    }
  }
}

const stats = { written: 0, skipped: 0, missing: 0, bytes: 0 }

async function one(z, x, y) {
  const out = join(outDir, `${z}`, `${x}`, `${y}.webp`)
  if (!force && (await exists(out))) {
    stats.skipped++
    stats.bytes += (await stat(out)).size
    return
  }
  const src = await source(z, x, y)
  if (!src) {
    stats.missing++
    return
  }
  // sharp sniffs the real format (the server sends some ".png" tiles as WebP).
  const webp = await sharp(src).webp({ quality, effort: 6 }).toBuffer()
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, webp)
  stats.written++
  stats.bytes += webp.length
}

const jobs = []
for (let z = minZoom; z <= maxZoom; z++) {
  const { nx, ny } = tileRange(z)
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) jobs.push([z, x, y])
}
console.log(`${jobs.length} tiles, zoom ${minZoom}-${maxZoom}, WebP quality ${quality}, ${concurrency} at a time`)

let next = 0
let done = 0
async function worker() {
  while (next < jobs.length) {
    const job = jobs[next++]
    await one(...job)
    if (++done % 200 === 0) console.log(`  ${done}/${jobs.length}`)
  }
}
await Promise.all(Array.from({ length: concurrency }, worker))
console.log(
  `written ${stats.written}, skipped ${stats.skipped} (already there), no tile ${stats.missing}; public/map = ${(stats.bytes / 1024 / 1024).toFixed(1)} MB`,
)
