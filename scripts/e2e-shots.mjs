// Drives the local dev server with real fixture saves and saves screenshots (dev-only helper).
// Usage: node scripts/e2e-shots.mjs [baseUrl] [outDir]
import { chromium } from 'playwright'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://localhost:5199/'
const out = process.argv[3] ?? '/tmp/shots'
const fixtures = join(process.cwd(), 'fixtures-local', 'nxnative-save')
const tabs = (process.env.TABS ?? 'Link & runes,Inventory,Horses,100% tracker,Map stamps').split(',')

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

await page.goto(base)
await page.screenshot({ path: `${out}/01-guide.png` })
await page.getByRole('button', { name: /nxnative/ }).click()
await page.screenshot({ path: `${out}/02-guide-nxnative.png` })
await page.getByRole('button', { name: 'Got it' }).click()
await page.screenshot({ path: `${out}/03-home.png`, fullPage: true })

await page.locator('input[type=file][webkitdirectory]').setInputFiles(fixtures)
await page.getByRole('heading', { name: /Which save/ }).waitFor()
await page.screenshot({ path: `${out}/04-saves.png`, fullPage: true })

await page.getByRole('button', { name: /^Edit /, }).first().click()
for (const [i, t] of tabs.entries()) {
  await page.getByRole('tab', { name: t }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/1${i}-tab-${t.replace(/[^a-z]+/gi, '_')}.png`, fullPage: true })
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors')
await browser.close()
