// Draws known places on the bundled map tiles so the world -> map transform can be checked by eye.
// Usage: node scripts/verify-map-projection.mjs [outDir]   (needs public/map from build-map-tiles.mjs)
// Same transform as src/lib/map/projection.ts: px = (x + 6000) / 64 * 2^z, py = (z + 5000) / 64 * 2^z.
import sharp from 'sharp'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const out = process.argv[2] ?? '/tmp/map-verify'
mkdirSync(out, { recursive: true })
const Z = 6
const R = 320 // half size of each crop, px (= metres at z6)
const places = [
  ['great-plateau-tower', 'Great Plateau Tower', -560.04, 1694.86],
  ['oman-au', 'Oman Au Shrine', -672.46, 1513.63],
  ['ja-baij', 'Ja Baij Shrine', -447.7, 1990.18],
  ['kakariko', 'Kakariko Village', 1806, 984.76],
  ['taloh-naeg', "Ta'loh Naeg Shrine (Kakariko)", 1841.22, 891.11],
  ['hateno', 'Hateno Village', 3592.74, 2121.85],
  ['hateno-tower', 'Hateno Tower', 2735.5, 2133.5],
  ['hyrule-castle', 'Hyrule Castle', -254, -611.37],
  ['central-tower', 'Central Tower', -788.64, 442.03],
]
const toPx = (x, z) => [((x + 6000) / 64) * 2 ** Z, ((z + 5000) / 64) * 2 ** Z]

for (const [slug, label, x, z] of places) {
  const [px, py] = toPx(x, z)
  const left = Math.round(px - R)
  const top = Math.round(py - R)
  const tiles = []
  for (let tx = Math.floor(left / 256); tx <= Math.floor((left + 2 * R) / 256); tx++)
    for (let ty = Math.floor(top / 256); ty <= Math.floor((top + 2 * R) / 256); ty++) {
      const f = join('public', 'map', `${Z}`, `${tx}`, `${ty}.webp`)
      if (existsSync(f)) tiles.push({ input: f, left: tx * 256 - left + 256, top: ty * 256 - top + 256 })
    }
  const size = 2 * R
  const cx = px - left
  const cy = py - top
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <circle cx="${cx}" cy="${cy}" r="14" fill="none" stroke="#ff2d55" stroke-width="3"/>
    <path d="M${cx - 30} ${cy}h22M${cx + 8} ${cy}h22M${cx} ${cy - 30}v22M${cx} ${cy + 8}v22" stroke="#ff2d55" stroke-width="3"/>
    <rect x="0" y="0" width="${size}" height="30" fill="rgba(0,0,0,0.65)"/>
    <text x="10" y="21" font-family="Helvetica" font-size="17" fill="#fff">${label.replace("'", '&#39;')}  (X ${x}, Z ${z})  z${Z}, 1 px = 1 m</text></svg>`)
  // Composite on a canvas with a 256 px margin so partial tiles at the edges can be placed.
  const canvas = await sharp({ create: { width: size + 512, height: size + 512, channels: 3, background: '#000' } })
    .composite(tiles)
    .png()
    .toBuffer()
  await sharp(canvas).extract({ left: 256, top: 256, width: size, height: size }).composite([{ input: svg }]).png().toFile(join(out, `${slug}.png`))
}
console.log(`wrote ${places.length} crops to ${out}`)
