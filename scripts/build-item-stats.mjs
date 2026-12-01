#!/usr/bin/env node
/**
 * Adds beginner-friendly stats to src/data/items.json from the game's own data
 * (leoetlino/botw, game version 1.6.0 + DLC 3.0).
 *
 *   node scripts/build-item-stats.mjs            # sparse-clones leoetlino/botw at the pinned commit into a temp dir
 *   BOTW_DATA=/path/to/botw node scripts/build-item-stats.mjs   # use a local checkout instead
 *
 * The script only ADDS fields. Every existing item, its order and its existing keys/values must stay
 * identical; it checks this against `git show HEAD:src/data/items.json` and refuses to write otherwise.
 * Running it twice gives the same file.
 *
 * Not derived: armor set bonuses. SeriesArmor.EnableCompBonus is set per tier, but which bonus a series
 * grants lives in game code, not in the data, so no set bonus names are written.
 *
 * Sources inside the game data:
 *   Actor/ActorLink/<actor>.yml                  GParamUser, ChemicalUser, Tags (CannotSell)
 *   Actor/GeneralParamList/<gparam>.gparamlist.yml   Item.SellingPrice, Bow.*, Armor.*, ArmorEffect.*,
 *                                                CureItem.*, Rod.MagicName
 *   Actor/Chemical/<chemical>.chemical.yml        weapon element (fire / ice / electric shapes)
 *   Message/Msg_USen.product.sarc/ActorType/*.msyt    <actor>_Desc
 *   Message/Msg_USen.product.sarc/StaticMsg/SpecialStatus.msyt   armor effect names
 *   Message/Msg_USen.product.sarc/StaticMsg/CookEffect.msyt      cooking effect names
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parse } from 'yaml'

const ROOT = resolve(import.meta.dirname, '..')
const ITEMS = join(ROOT, 'src/data/items.json')
const BOTW_REPO = 'https://github.com/leoetlino/botw.git'
const BOTW_COMMIT = 'f50b984f5e645dcf71b1c6340a8834bb1dee0153'
const SPARSE = ['Actor/ActorLink', 'Actor/GeneralParamList', 'Actor/Chemical', 'Message/Msg_USen.product.sarc']

/** Fields this script owns. They are stripped before re-adding so the script is idempotent. */
const OWNED = [
  'desc',
  'sellPrice',
  'element',
  'multishot',
  'rapidFire',
  'zoom',
  'defenseByTier',
  'effect',
  'hp',
  'cookEffect',
  'cookPotency',
]

function getData() {
  if (process.env.BOTW_DATA) return { dir: resolve(process.env.BOTW_DATA), cleanup() {} }
  const dir = mkdtempSync(join(tmpdir(), 'botw-data-'))
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
  console.log(`Fetching leoetlino/botw @ ${BOTW_COMMIT.slice(0, 7)} (sparse) into ${dir}`)
  git('init', '-q')
  git('remote', 'add', 'origin', BOTW_REPO)
  git('config', 'core.sparseCheckout', 'true')
  git('sparse-checkout', 'set', '--no-cone', ...SPARSE.map((p) => `/${p}/`))
  git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', BOTW_COMMIT)
  git('checkout', '-q', 'FETCH_HEAD')
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

/** aamp/byml YAML uses custom tags (!obj, !list, !str32, !u …). Their payloads are plain YAML, so strip the tags. */
function readParamYaml(file) {
  const text = readFileSync(file, 'utf8').replace(/!(?:io|list|obj|str32|str64|str256|vec2|vec3|vec4|color|quat|u|curve|buffer_\w+)(?=[\s,}\]])/g, '')
  return parse(text, { uniqueKeys: false, logLevel: 'error' })
}

/** msyt: { entries: { key: { contents: [ {text}, {control}, … ] } } }. Keep text nodes only. */
function readMsyt(file) {
  const doc = parse(readFileSync(file, 'utf8'), { logLevel: 'error' })
  const out = new Map()
  for (const [key, entry] of Object.entries(doc.entries ?? {})) {
    const text = (entry.contents ?? [])
      .filter((n) => typeof n.text === 'string')
      .map((n) => n.text)
      .join('')
    out.set(key, text)
  }
  return out
}

function clean(text) {
  return text
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .trim()
}

/**
 * Armor ArmorEffect.EffectType → SpecialStatus.msyt name key. Compounds list every part that has its own
 * status name. Two compounds have a second part without one and keep only the named part:
 * ResistHotAndWakeWind (Island Lobster Shirt) and ClimbSpeedAndBeamPowerUp (Ravio's Hood).
 */
const ARMOR_EFFECT = {
  AttackUp: ['AttackUp'],
  ClimbSpeed: ['ClimbSpeedUp'],
  ClimbSpeedAndBeamPowerUp: ['ClimbSpeedUp'],
  Quietness: ['Quietness'],
  ResistAncient: ['ReduceAncientEnemyDamge'],
  ResistBurn: ['Fireproof'],
  ResistBurnAndResistAncient: ['Fireproof', 'ReduceAncientEnemyDamge'],
  ResistCold: ['ResistCold'],
  ResistColdAndResistAncient: ['ResistCold', 'ReduceAncientEnemyDamge'],
  ResistElectric: ['ResistElectric'],
  ResistElectricAndResistAncient: ['ResistElectric', 'ReduceAncientEnemyDamge'],
  ResistFreeze: ['ResistFreeze'],
  ResistHot: ['ResistHot'],
  ResistHotAndWakeWind: ['ResistHot'],
  ResistLightning: ['ResistLightning'],
  SandMove: ['SandMoveSpeedUp'],
  SnowMove: ['SnowMovingSpeed'],
  SwimSpeed: ['SwimSpeedUp'],
  SwimSpeedAndResistAncient: ['SwimSpeedUp', 'ReduceAncientEnemyDamge'],
}

/** Material CureItem.EffectType → CookEffect.msyt `<key>_Name` (the dish prefix the game shows, e.g. "Hearty "). */
const COOK_EFFECT = {
  AttackUp: 'AttackUp',
  DefenseUp: 'DefenseUp',
  ExGutsMaxUp: 'ExGutsMaxUp',
  Fireproof: 'Fireproof',
  GutsRecover: 'GutsRecover',
  LifeMaxUp: 'LifeMaxUp',
  MovingSpeed: 'AllSpeed',
  Quietness: 'Quietness',
  ResistCold: 'ResistCold',
  ResistElectric: 'ResistElectric',
  ResistHot: 'ResistHot',
}

function elementOf(dir, link, gp) {
  const magic = gp?.param_root?.objects?.Rod?.MagicName
  if (typeof magic === 'string' && magic) {
    if (/^FireRod/.test(magic)) return 'fire'
    if (/^IceRod/.test(magic)) return 'ice'
    if (/^ThunderRod/.test(magic)) return 'electric'
  }
  const chem = link.ChemicalUser
  if (!chem || chem === 'Dummy') return undefined
  const file = join(dir, 'Actor/Chemical', `${chem}.chemical.yml`)
  if (!existsSync(file)) return undefined
  const text = readFileSync(file, 'utf8')
  const shapes = [...text.matchAll(/shape_\d+: !obj \{name: !str32 (\w*), res_type_id: !str32 (\w*)/g)].map((m) => `${m[1]} ${m[2]}`.toLowerCase())
  // Wooden weapons have a burnable shape named "fire"; only the elemental blades use these resource types.
  if (shapes.some((s) => /metal_fire/.test(s))) return 'fire'
  if (shapes.some((s) => /icemagicweapon/.test(s))) return 'ice'
  if (shapes.some((s) => /electric_sword/.test(s))) return 'electric'
  return undefined
}

function main() {
  const original = JSON.parse(execFileSync('git', ['show', 'HEAD:src/data/items.json'], { cwd: ROOT, encoding: 'utf8' }))
  const items = JSON.parse(readFileSync(ITEMS, 'utf8'))
  for (const it of items) for (const k of OWNED) delete it[k]

  const { dir, cleanup } = getData()
  try {
    const msgDir = join(dir, 'Message/Msg_USen.product.sarc')
    const descs = new Map()
    for (const f of readdirSync(join(msgDir, 'ActorType'))) for (const [k, v] of readMsyt(join(msgDir, 'ActorType', f))) descs.set(k, v)
    const status = readMsyt(join(msgDir, 'StaticMsg/SpecialStatus.msyt'))
    const cook = readMsyt(join(msgDir, 'StaticMsg/CookEffect.msyt'))
    const statusName = (key) => {
      const v = status.get(`${key}_Name`)
      if (!v) throw new Error(`SpecialStatus has no ${key}_Name`)
      return clean(v)
    }
    const cookName = (key) => {
      const v = cook.get(`${key}_Name`)
      if (!v) throw new Error(`CookEffect has no ${key}_Name`)
      return clean(v)
    }

    const linkCache = new Map()
    const actorData = (actor) => {
      if (linkCache.has(actor)) return linkCache.get(actor)
      const lf = join(dir, 'Actor/ActorLink', `${actor}.yml`)
      if (!existsSync(lf)) throw new Error(`No ActorLink for ${actor}`)
      const lr = readParamYaml(lf).param_root.objects
      const link = lr.LinkTarget
      const tags = Object.values(lr.Tags ?? {})
      const gpName = link.GParamUser
      const gf = join(dir, 'Actor/GeneralParamList', `${gpName}.gparamlist.yml`)
      const gp = gpName && gpName !== 'Dummy' && existsSync(gf) ? readParamYaml(gf) : undefined
      const v = { link, tags, gp, o: gp?.param_root?.objects ?? {} }
      linkCache.set(actor, v)
      return v
    }

    const unmapped = new Set()
    for (const it of items) {
      const { link, tags, gp, o } = actorData(it.actor)
      const desc = descs.get(`${it.actor}_Desc`)
      if (desc && clean(desc)) it.desc = clean(desc)

      const price = o.Item?.SellingPrice
      if (!tags.includes('CannotSell') && typeof price === 'number' && price > 0 && it.pouch !== false) it.sellPrice = price

      if (it.category === 'weapon' || it.category === 'bow') {
        const el = elementOf(dir, link, gp)
        if (el) it.element = el
      }
      if (it.category === 'bow') {
        const bow = o.Bow ?? {}
        // Lead/rapid shot counts are also filled in for bows enemies fire in volleys; only the Is* flag
        // makes them apply to Link (Lynel bows, Great Eagle, Forest Dweller's; Duplex Bow).
        if (bow.IsLeadShot === true && bow.LeadShotNum > 1) it.multishot = bow.LeadShotNum
        if (bow.IsRapidFire === true && bow.RapidFireNum > 1) it.rapidFire = bow.RapidFireNum
        if (bow.IsLongRange === true) it.zoom = true
      }
      if (it.category === 'armor') {
        const tiers = [it.actor, ...(it.upgrades ?? [])]
        it.defenseByTier = tiers.map((a) => {
          const d = actorData(a).o.Armor?.DefenceAddLevel
          if (typeof d !== 'number') throw new Error(`No DefenceAddLevel for ${a}`)
          return d
        })
        if (it.defenseByTier[0] !== it.defense) throw new Error(`${it.actor}: defense ${it.defense} ≠ ${it.defenseByTier[0]}`)
        // Every upgrade tier has the same EffectType as its base (checked 2026-12-01), so the base is read.
        const type = o.ArmorEffect?.EffectType
        if (type && type !== 'None') {
          if (ARMOR_EFFECT[type]) it.effect = ARMOR_EFFECT[type].map(statusName)
          else unmapped.add(`armor ${type}`)
        }
      }
      const cure = o.CureItem
      if (cure && (it.category === 'material' || it.category === 'food')) {
        if (cure.HitPointRecover > 0) it.hp = cure.HitPointRecover
        const type = cure.EffectType
        if (type && type !== 'None') {
          if (COOK_EFFECT[type]) {
            it.cookEffect = cookName(COOK_EFFECT[type])
            if (cure.EffectLevel > 0) it.cookPotency = cure.EffectLevel
          } else unmapped.add(`cook ${type}`)
        }
      }
    }
    if (unmapped.size) throw new Error(`Unmapped effect types: ${[...unmapped].join(', ')}`)

    // Every original item, order and value must survive unchanged.
    if (items.length !== original.length) throw new Error(`Item count changed: ${original.length} → ${items.length}`)
    original.forEach((o, i) => {
      const n = items[i]
      if (n.actor !== o.actor) throw new Error(`Order changed at ${i}: ${o.actor} → ${n.actor}`)
      for (const [k, v] of Object.entries(o)) {
        if (OWNED.includes(k)) continue
        if (JSON.stringify(n[k]) !== JSON.stringify(v)) throw new Error(`${o.actor}.${k} changed`)
      }
      for (const k of Object.keys(n)) if (!(k in o) && !OWNED.includes(k)) throw new Error(`${o.actor}: unexpected key ${k}`)
    })

    writeFileSync(ITEMS, JSON.stringify(items, null, 1))
    const count = (k) => items.filter((i) => i[k] !== undefined).length
    console.log(`Wrote ${items.length} items to src/data/items.json`)
    for (const k of OWNED) console.log(`  ${k.padEnd(14)} ${count(k)}`)
  } finally {
    cleanup()
  }
}

main()
