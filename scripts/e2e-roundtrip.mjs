// End-to-end: open a copy of the fixture saves in real Chrome, edit, save, run the generated
// put-back command in zsh against a fake HOME, reopen and verify. Dev-only helper.
import { chromium } from 'playwright'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, statSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const base = process.argv[2] ?? 'http://localhost:5199/'
const home = mkdtempSync(join(tmpdir(), 'botw-e2e-'))
const saveRoot = join(home, 'Library/Application Support/nxnative/01007EF00011E000/save')
mkdirSync(join(home, 'Downloads'), { recursive: true })
cpSync(join(process.cwd(), 'fixtures-local/nxnative-save'), saveRoot, { recursive: true })
const slotFile = join(saveRoot, '1/game_data.sav')
// keep a stable, known mtime like a real save
utimesSync(slotFile, 1795604983, 1795604983)

const rupees = (file) => {
  const d = readFileSync(file)
  const h = 0x23149bf8
  for (let o = 12; o < d.length - 4; o += 8) if (d.readUInt32LE(o) === h) return d.readInt32LE(o + 4)
}

const fail = (m) => {
  console.error('FAIL:', m)
  process.exit(1)
}

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(base)
await page.getByRole('button', { name: /nxnative/ }).click()
await page.getByRole('button', { name: 'Got it' }).click()

async function openFolder() {
  await page.locator('input[type=file][webkitdirectory]').first().setInputFiles(saveRoot)
  await page.getByRole('heading', { name: /Which save/ }).waitFor()
}
await openFolder()
await page.getByRole('button', { name: /^Edit Manual save/ }).click()

// Edit: rupees
const r = page.getByLabel('Rupees', { exact: true })
await r.fill('5000')
await r.press('Enter')
// Edit: stamps in Eldin
await page.getByRole('tab', { name: 'Map stamps' }).click()
await page.getByRole('button', { name: /^Eldin/ }).click()
await page.getByRole('button', { name: /^Place \d+ stamps/ }).click()
await page.getByText(/2 unsaved changes/).waitFor()

// Save
await page.getByRole('button', { name: 'Save changes' }).click()
await page.getByLabel(/I closed the game/).check()
const downloads = []
page.on('download', async (d) => downloads.push(d))
await page.getByRole('button', { name: 'Download backup' }).click()
await page.getByText('Downloaded').waitFor()
await page.getByRole('button', { name: 'Download edited save' }).click()
await page.getByRole('heading', { name: /Last step/ }).waitFor()
await page.waitForTimeout(800)
for (const d of downloads) await d.saveAs(join(home, 'Downloads', d.suggestedFilename()))
const names = downloads.map((d) => d.suggestedFilename())
if (!names.some((n) => /^BotW-backup-slot1-.*\.zip$/.test(n))) fail('no backup zip: ' + names)
const edited = names.find((n) => /^BotW-slot1-edited-.*\.sav$/.test(n))
if (!edited) fail('no edited file: ' + names)
if (rupees(join(home, 'Downloads', edited)) !== 5000) fail('edited file rupees wrong')

const cmd = await page.locator('.code-block').innerText()
const run = (c) => execFileSync('zsh', ['-c', c], { env: { HOME: home, PATH: process.env.PATH } }).toString().trim()
const out1 = run(cmd)
if (!out1.includes('Done')) fail('command did not finish: ' + out1)
if (rupees(slotFile) !== 5000) fail('slot file not replaced')
await page.getByRole('button', { name: 'It said Done' }).click()
await page.getByRole('button', { name: 'Close' }).last().click()

// Second save in the same session must also pass the mtime check
await page.getByRole('tab', { name: 'Link & runes' }).click()
const r2 = page.getByLabel('Rupees', { exact: true })
await r2.fill('7777')
await r2.press('Enter')
await page.getByRole('button', { name: 'Save changes' }).click()
await page.getByLabel(/I closed the game/).check()
const dl2 = page.waitForEvent('download')
await page.getByRole('button', { name: /Download edited save/ }).click()
const d2 = await dl2
await d2.saveAs(join(home, 'Downloads', d2.suggestedFilename()))
await page.getByRole('heading', { name: /Last step/ }).waitFor()
const cmd2 = await page.locator('.code-block').innerText()
// Undo after a save must show unsaved changes again (dirty is tracked by content, not by counting).


// Simulate the game saving again in between: the command must refuse.
utimesSync(slotFile, new Date(), new Date())
const stopped = run(cmd2)
if (!stopped.includes('Stopped')) fail('mtime guard did not stop: ' + stopped)
if (rupees(slotFile) !== 5000) fail('guard let the file be overwritten')

// Restore expected mtime and run again: now it must succeed.
const stampedSecs = Number(/-r (\d+)/.exec(cmd)?.[1])
utimesSync(slotFile, stampedSecs, stampedSecs)
const out2 = run(cmd2)
if (!out2.includes('Done') || rupees(slotFile) !== 7777) fail('second save failed: ' + out2)

await page.getByRole('button', { name: 'It said Done' }).click()
await page.getByRole('button', { name: 'Close' }).last().click()

// Back to My saves WITHOUT reopening the folder, open the same slot again, edit, save:
// must not be blocked by a false "game saved again".
await page.getByRole('button', { name: 'Back to my saves' }).click()
await page.getByRole('button', { name: /^Edit Manual save/ }).click()
const r4 = page.getByLabel('Rupees', { exact: true })
if ((await r4.inputValue()) !== '7777') fail('reopened slot does not show saved rupees: ' + (await r4.inputValue()))
await r4.fill('8888')
await r4.press('Enter')
await page.getByRole('button', { name: 'Save changes' }).click()
await page.getByLabel(/I closed the game/).check()
const dl5 = page.waitForEvent('download')
await page.getByRole('button', { name: 'Download edited save' }).click()
const d5 = await dl5
await d5.saveAs(join(home, 'Downloads', d5.suggestedFilename()))
await page.getByRole('heading', { name: /Last step/ }).waitFor({ timeout: 3000 }).catch(() => fail('reopened slot save was blocked'))
const out3 = run(await page.locator('.code-block').innerText())
if (!out3.includes('Done') || rupees(slotFile) !== 8888) fail('third save failed: ' + out3)
await page.getByRole('button', { name: 'It said Done' }).click()
await page.getByRole('button', { name: 'Close' }).last().click()

// Reopen folder from disk and check the list reflects the change
await page.getByRole('button', { name: 'Back to my saves' }).click()
await openFolder()
const card = await page.getByRole('button', { name: /^Edit Manual save/ }).innerText()
await page.getByRole('button', { name: /^Edit Manual save/ }).click()
await page.getByRole('tab', { name: 'Link & runes' }).click()
const r3 = page.getByLabel('Rupees', { exact: true })
await r3.fill('1')
await r3.press('Enter')
await page.getByRole('heading', { name: 'Wallet' }).click() // shortcuts are ignored while typing in a field
await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
await page.getByText(/No changes yet/).waitFor({ timeout: 3000 }).catch(() => fail('undo back to the loaded state should be clean'))
// Typing into the save-folder path field must keep focus (regression: focus stolen per keystroke)
await r3.fill('2')
await r3.press('Enter')
await page.getByRole('button', { name: 'Save changes' }).click()
await page.getByLabel(/I closed the game/).check()
const dl3 = page.waitForEvent('download')
await page.getByRole('button', { name: 'Download backup' }).click()
await (await dl3).cancel()
const dl4 = page.waitForEvent('download')
await page.getByRole('button', { name: 'Download edited save' }).click()
await (await dl4).cancel()
const field = page.getByLabel(/Your save folder/)
await field.fill('')
await field.pressSequentially('/tmp/typed path', { delay: 20 })
if ((await field.inputValue()) !== '/tmp/typed path') fail('path field lost keystrokes: ' + (await field.inputValue()))
if (!card.includes('8,888 rupees')) fail('reloaded card does not show new rupees: ' + card)

// Restore the very first backup: game_data.sav goes back to the original rupees (1454).
const zipName = names.find((n) => n.endsWith('.zip'))
await page.keyboard.press('Escape') // close the open save dialog
page.once('dialog', (d) => d.accept()) // "leave with unsaved changes?" → yes
await page.getByRole('button', { name: /Restore backup/ }).first().click()
await page.locator('input[type=file][accept*=zip]').setInputFiles(join(home, 'Downloads', zipName))
await page.getByRole('heading', { name: 'Slot 1' }).waitFor()
const dl6 = page.waitForEvent('download')
await page.getByRole('button', { name: /Get the save/ }).click()
const d6 = await dl6
await d6.saveAs(join(home, 'Downloads', d6.suggestedFilename()))
const field2 = page.getByLabel(/Your save folder/)
await field2.fill('~/Library/Application Support/nxnative/01007EF00011E000/save')
const out4 = run(await page.locator('.code-block').innerText())
if (!out4.includes('Done') || rupees(slotFile) !== 1454) fail('restore failed: ' + out4 + ' rupees=' + rupees(slotFile))

console.log('ROUNDTRIP OK', { edited, mtime: statSync(slotFile).mtimeMs, errors })
await browser.close()
