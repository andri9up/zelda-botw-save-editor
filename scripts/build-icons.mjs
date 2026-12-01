#!/usr/bin/env node
/**
 * Builds one small icon per catalog item into public/items/<actor>.webp, plus
 * src/data/item-icons.json (sorted list of actors that have an icon).
 *
 *   node scripts/build-icons.mjs                      # downloads the sprite sheets (pinned commit) to a temp dir
 *   ICON_SRC=/path/to/zelda-botw node scripts/build-icons.mjs   # use a local copy of savegame-editors/zelda-botw
 *   node scripts/build-icons.mjs --sheet /tmp/icons.png         # also render a labelled contact sheet for checking
 *
 * Source: Marc Robledo's savegame-editors (MIT code), `zelda-botw/assets/*.png` sprite sheets
 * (64x64 cells, 16 per row) and the cell lists in `zelda-botw.icons.js`. The artwork itself is Nintendo's.
 * The cell lists are parsed as data; the downloaded JavaScript is never executed.
 *
 * Armor upgrade tiers share the base piece's icon, so only base actors get a file. Not part of
 * `npm run build`: the outputs are committed and CI needs no network.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(ROOT, 'public/items')
const LIST = join(ROOT, 'src/data/item-icons.json')
const COMMIT = 'ecc3d0335d41dd5c28bb3bb97fbea6e287f3e74d'
const RAW = `https://raw.githubusercontent.com/marcrobledo/savegame-editors/${COMMIT}/zelda-botw`
const SIZE = 64
const COLS = 16
const SHEETS = [
  'Armor_Head', 'Armor_Upper', 'Armor_Lower', 'Item_Chilled', 'Item_ChilledFish', 'Item_Enemy', 'Item_Material',
  'Item_Meat', 'Item_Roast', 'Item_RoastFish', 'Item_FishGet', 'Item_Fruit', 'Item_InsectGet', 'Item_MushroomGet',
  'Item_Ore', 'Item_PlantGet', 'Item_Cook', 'Weapon_Sword', 'Weapon_Lsword', 'Weapon_Spear', 'Weapon_Bow',
  'Weapon_Shield', 'Other',
]

const args = process.argv.slice(2)
const sheetOut = args.includes('--sheet') ? args[args.indexOf('--sheet') + 1] : undefined

async function getSource() {
  if (process.env.ICON_SRC) return { dir: resolve(process.env.ICON_SRC), cleanup() {} }
  const dir = mkdtempSync(join(tmpdir(), 'botw-icons-'))
  mkdirSync(join(dir, 'assets'))
  console.log(`Downloading sprite sheets @ ${COMMIT.slice(0, 7)} into ${dir}`)
  const files = ['zelda-botw.icons.js', ...SHEETS.map((s) => `assets/${s}.png`)]
  for (const f of files) {
    const res = await fetch(`${RAW}/${f}`)
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`)
    writeFileSync(join(dir, f), Buffer.from(await res.arrayBuffer()))
  }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

/** Reads `NAME:['a','b',…]` lists and the REPEAT_ARMOR_ICONS arrays out of zelda-botw.icons.js as data. */
function parseIconLists(js) {
  const strings = (body) => [...body.matchAll(/'([^']*)'/g)].map((m) => m[1])
  const start = js.indexOf('var ICONS={')
  const end = js.indexOf('};', start)
  if (start < 0 || end < 0) throw new Error('ICONS block not found')
  const icons = {}
  for (const m of js.slice(start, end).matchAll(/(\w+):\[([^\]]*)\]/g)) icons[m[1]] = strings(m[2])
  const arr = (name) => {
    const m = new RegExp(`var ${name}=\\[([^\\]]*)\\]`).exec(js)
    if (!m) throw new Error(`${name} not found`)
    return strings(m[1])
  }
  for (const s of SHEETS) if (!icons[s]) throw new Error(`No cell list for ${s}`)
  return { icons, repeat1: arr('REPEAT_ARMOR_ICONS_1'), repeat2: arr('REPEAT_ARMOR_ICONS_2') }
}

/** Port of BOTW_Icons._getItemIcon (without dye cells). Returns the sheet and cell index, or null. */
function makeLookup({ icons, repeat1, repeat2 }) {
  return (actor) => {
    let sheet
    let id
    let m
    if ((m = /^Armor_([0-9]{3})_(Head|Upper|Lower)/.exec(actor))) {
      sheet = `Armor_${m[2]}`
      id = m[1]
      // Bozai's loaner Snow Boots use the shop Snow Boots cell. Marc's original compares the wrong capture
      // group here, so the fix never applies there.
      if (m[2] === 'Lower' && id === '140') id = '141'
      const i = repeat1.indexOf(id)
      if (i >= 0) id = repeat2[Math.floor(i / 4)]
    } else if ((m = /^Item_(Chilled|ChilledFish|Enemy|Material|Meat|Roast|RoastFish)_([0-9]{2})/.exec(actor))) {
      sheet = `Item_${m[1]}`
      id = m[2]
    } else if (actor === 'Item_Enemy_Put_57') {
      sheet = 'Item_Enemy'
      id = 'Put_57'
    } else if (
      (m = /^Item_(FishGet|Fruit|InsectGet|MushroomGet|Ore|PlantGet)_([A-Z][A-B]?)/.exec(
        actor.replace('Animal_Insect_', 'Item_InsectGet_').replace('Mushroom_', 'MushroomGet_').replace('Plant_', 'PlantGet_'),
      ))
    ) {
      sheet = `Item_${m[1]}`
      id = m[2]
      // Hearty/Ironshell/Razorclaw crabs picked up as animals use the "Normal" cells.
      if ((id === 'K' || id === 'O' || id === 'Z') && actor.startsWith('Animal_Insect_')) id = `Normal${id}`
    } else if ((m = /^Item_Cook_([A-P]_[0-9]{2})/.exec(actor))) {
      sheet = 'Item_Cook'
      id = m[1]
    } else if ((m = /^Weapon_(Sword|Lsword|Spear|Bow|Shield)_([0-9]{3})/.exec(actor))) {
      sheet = `Weapon_${m[1]}`
      id = m[2]
    } else {
      sheet = 'Other'
      id = actor
    }
    const index = icons[sheet].indexOf(id)
    return index < 0 ? null : { sheet, index }
  }
}

async function main() {
  const catalog = JSON.parse(readFileSync(join(ROOT, 'src/data/items.json'), 'utf8'))
  const { dir, cleanup } = await getSource()
  try {
    const lists = parseIconLists(readFileSync(join(dir, 'zelda-botw.icons.js'), 'utf8'))
    const lookup = makeLookup(lists)
    const sheets = {}
    for (const s of SHEETS) {
      const img = sharp(join(dir, 'assets', `${s}.png`)).ensureAlpha()
      const { data, info } = await img.raw().toBuffer({ resolveWithObject: true })
      sheets[s] = { data, width: info.width, height: info.height }
    }
    const cell = (sheet, index) => {
      const { data, width, height } = sheets[sheet]
      const x0 = (index % COLS) * SIZE
      const y0 = Math.floor(index / COLS) * SIZE
      if (x0 + SIZE > width || y0 + SIZE > height) return null
      const out = Buffer.alloc(SIZE * SIZE * 4)
      for (let y = 0; y < SIZE; y++) data.copy(out, y * SIZE * 4, ((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + SIZE) * 4)
      return out
    }

    mkdirSync(OUT_DIR, { recursive: true })
    const have = []
    const misses = []
    const placed = [] // { actor, name, category, sheet, index }
    const byHash = new Map()
    for (const it of catalog) {
      const hit = lookup(it.actor)
      const px = hit && cell(hit.sheet, hit.index)
      let opaque = 0
      if (px) for (let i = 3; i < px.length; i += 4) if (px[i] > 16) opaque++
      if (!hit || !px || opaque < 40) {
        misses.push(it)
        continue
      }
      const hash = createHash('sha1').update(px).digest('hex')
      if (it.category !== 'armor') byHash.set(hash, [...(byHash.get(hash) ?? []), it.actor])
      const webp = await sharp(px, { raw: { width: SIZE, height: SIZE, channels: 4 } })
        .webp({ quality: 82, alphaQuality: 90, effort: 6 })
        .toBuffer()
      writeFileSync(join(OUT_DIR, `${it.actor}.webp`), webp)
      have.push(it.actor)
      placed.push({ ...it, ...hit, px })
    }
    // Remove icons from earlier runs that no longer map to a catalog item.
    const keep = new Set(have.map((a) => `${a}.webp`))
    for (const f of readdirSync(OUT_DIR)) if (!keep.has(f)) rmSync(join(OUT_DIR, f))
    have.sort()
    writeFileSync(LIST, JSON.stringify(have, null, 1) + '\n')

    const dupes = [...byHash.values()].filter((a) => a.length > 1)
    const bytes = readdirSync(OUT_DIR).reduce((n, f) => n + readFileSync(join(OUT_DIR, f)).length, 0)
    const pouch = catalog.filter((c) => c.pouch !== false)
    const pouchHave = pouch.filter((c) => keep.has(`${c.actor}.webp`))
    console.log(`Icons: ${have.length}/${catalog.length} catalog items (${pouchHave.length}/${pouch.length} pouch items), ${(bytes / 1024).toFixed(0)} KiB in public/items`)
    const byCat = {}
    for (const c of catalog) {
      byCat[c.category] ??= [0, 0]
      byCat[c.category][1]++
      if (keep.has(`${c.actor}.webp`)) byCat[c.category][0]++
    }
    for (const [k, [a, b]] of Object.entries(byCat)) console.log(`  ${k.padEnd(9)} ${a}/${b}`)
    console.log(`Misses (${misses.length}): ${misses.map((m) => `${m.actor} (${m.name})`).join(', ')}`)
    if (dupes.length) console.log(`Identical tiles shared by different actors: ${dupes.map((d) => d.join(' = ')).join('; ')}`)

    if (sheetOut) {
      await contactSheet(perSheetPicks(placed), sheetOut)
      await contactSheet(randomPicks(placed, 60), sheetOut.replace(/(\.png)?$/, '-random.png'))
    }
  } finally {
    cleanup()
  }
}

/** Per source sheet: first, last, last-row and a few middle cells (off-by-one errors are per sheet). */
function perSheetPicks(placed) {
  const picks = []
  for (const s of SHEETS) {
    const on = placed.filter((p) => p.sheet === s).sort((a, b) => a.index - b.index)
    if (!on.length) continue
    const lastRow = Math.floor(on[on.length - 1].index / COLS)
    const want = new Set([0, on.length - 1, Math.floor(on.length / 3), Math.floor((2 * on.length) / 3)])
    const lr = on.findIndex((p) => Math.floor(p.index / COLS) === lastRow)
    if (lr >= 0) want.add(lr)
    for (const i of [...want].sort((a, b) => a - b)) picks.push(on[i])
  }
  return picks
}

/** Deterministic random sample (mulberry32, fixed seed). */
function randomPicks(placed, n) {
  let seed = 0x5eed
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pool = placed.slice()
  const out = []
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0])
  return out
}

/** Renders picked icons with their item names on the app's dark surface colour. */
async function contactSheet(picks, file) {
  const cols = 6
  const cw = 260
  const ch = 76
  const rows = Math.ceil(picks.length / cols)
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const parts = []
  const composites = []
  for (const [i, p] of picks.entries()) {
    const x = (i % cols) * cw
    const y = Math.floor(i / cols) * ch
    composites.push({ input: await sharp(p.px, { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer(), left: x + 6, top: y + 6 })
    parts.push(`<text x="${x + 76}" y="${y + 30}" font-size="13" fill="#e7f1f5" font-family="sans-serif">${esc(p.name.slice(0, 26))}</text>`)
    parts.push(`<text x="${x + 76}" y="${y + 50}" font-size="11" fill="#7d97a3" font-family="sans-serif">${esc(p.sheet)} #${p.index}</text>`)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * cw}" height="${rows * ch}"><rect width="100%" height="100%" fill="#11202c"/>${parts.join('')}</svg>`
  await sharp(Buffer.from(svg)).composite(composites).png().toFile(file)
  console.log(`Contact sheet (${picks.length} icons): ${file}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
