// Screenshots of the map page (dev-only helper). Usage: node scripts/e2e-map-shots.mjs [baseUrl] [outDir]
// Needs the dev server and fixtures-local/nxnative-save for the "from my save" shots.
import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://localhost:5199/'
const out = process.argv[3] ?? '/tmp/map-shots'
mkdirSync(out, { recursive: true })
const fixtures = join(process.cwd(), 'fixtures-local', 'nxnative-save')
const errors = []

const browser = await chromium.launch({ channel: 'chrome' })

async function open(viewport, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 760, isMobile: viewport.width < 760 })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name}: ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n')}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`))
  return { ctx, page }
}

const settle = async (page, ms = 1200) => {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(ms)
}
const shot = (page, f) => page.screenshot({ path: join(out, f) })

for (const [label, viewport] of [
  ['desktop', { width: 1360, height: 900 }],
  ['phone', { width: 390, height: 844 }],
]) {
  const phone = label === 'phone'
  // 1. No save: manual mode.
  {
    const { ctx, page } = await open(viewport, label)
    await page.goto(`${base}#/map`)
    await page.locator('.leaflet-container').waitFor()
    await settle(page)
    await shot(page, `${label}-01-manual.png`)
    if (phone) {
      await page.getByRole('button', { name: 'Filters & list' }).click()
      await page.waitForTimeout(300)
      await shot(page, `${label}-02-manual-sheet.png`)
      // Tick the first item in the list.
      await page.locator('.map-tick').first().click()
      await page.waitForTimeout(200)
      await shot(page, `${label}-03-manual-ticked.png`)
      await page.locator('.map-row-main').first().click()
      await settle(page, 1200)
      await shot(page, `${label}-04-popup.png`)
    } else {
      await page.locator('.map-tick').first().click()
      await page.locator('.map-row-main').first().click()
      await settle(page, 1200)
      await shot(page, `${label}-04-popup.png`)
    }
    await ctx.close()
  }
  // 2. Deep link (no save): Kakariko and a Korok.
  {
    const { ctx, page } = await open(viewport, label)
    await page.goto(`${base}#/map?focus=Location_Kakariko`)
    await page.locator('.leaflet-container').waitFor()
    await settle(page, 1600)
    await shot(page, `${label}-05-deeplink-kakariko.png`)
    await page.goto(`${base}#/map?focus=MapTower_07`)
    await settle(page, 1600)
    await shot(page, `${label}-06-deeplink-plateau-tower.png`)
    await ctx.close()
  }
  // 3. With the fixture save: from-save mode, Link marker, tracker deep link.
  if (existsSync(fixtures)) {
    const { ctx, page } = await open(viewport, label)
    await page.goto(base)
    const nx = page.getByRole('button', { name: /nxnative/ })
    if (await nx.isVisible().catch(() => false)) {
      await nx.click()
      await page.getByRole('button', { name: 'Got it' }).click()
    }
    await page.locator('input[type=file][webkitdirectory]').first().setInputFiles(fixtures)
    await page.getByRole('heading', { name: /Which save/ }).waitFor()
    await page.goto(`${base}#/map`)
    await page.locator('.leaflet-container').waitFor()
    await settle(page)
    await shot(page, `${label}-07-save.png`)
    await page.getByRole('button', { name: 'Go to Link' }).click()
    await settle(page, 1500)
    await shot(page, `${label}-08-save-link.png`)
    // Tracker -> Show on map (save open in the editor).
    await page.goto(`${base}#/saves`)
    await page.getByRole('button', { name: /^Edit /, }).first().click()
    await page.getByRole('tab', { name: '100% tracker' }).click()
    await page.getByRole('button', { name: /^Shrines:/ }).click()
    await page.getByRole('link', { name: /^Show .* on the map$/ }).first().click()
    await page.locator('.leaflet-container').waitFor()
    await settle(page, 1800)
    await shot(page, `${label}-09-tracker-deeplink.png`)
    await ctx.close()
  }
}
const uniq = [...new Set(errors)]
console.log(uniq.length ? `ERRORS (${errors.length}, ${uniq.length} distinct):\n` + uniq.join('\n---\n') : 'no console errors')
await browser.close()
