import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, utimesSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { putBackCommand, MSG } from './export'

/** Runs the generated PowerShell put-back command in every PowerShell found (CI: windows-latest). */
function shells(): string[] {
  const found: string[] = []
  for (const exe of ['pwsh', 'powershell']) {
    try {
      execFileSync(exe, ['-NoProfile', '-Command', 'exit 0'], { stdio: 'ignore' })
      found.push(exe)
    } catch {
      /* not installed */
    }
  }
  return found
}

const available = shells()

it.skipIf(available.length > 0)('PowerShell not installed here; these run on the Windows CI job', () => {})

describe.each(available)('putBackCommand in %s', (exe) => {
  const setup = () => {
    const home = mkdtempSync(join(tmpdir(), "botw ps 'q' $x-"))
    const root = join(home, 'Ryujinx', 'bis', 'user', 'save', '0000000000000004', '0')
    const mirror = join(home, 'Ryujinx', 'bis', 'user', 'save', '0000000000000004', '1')
    const dl = join(home, 'Downloads')
    for (const d of [join(root, '1'), join(mirror, '1'), dl]) mkdirSync(d, { recursive: true })
    writeFileSync(join(root, '1', 'game_data.sav'), 'old')
    writeFileSync(join(mirror, '1', 'game_data.sav'), 'old')
    utimesSync(join(root, '1', 'game_data.sav'), 1795604983, 1795604983)
    writeFileSync(join(dl, 'edited.sav'), 'new')
    return { root, mirror, dl }
  }
  const run = (c: string) => execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', c]).toString().trim()
  const cmd = (s: ReturnType<typeof setup>, loaded: number, file = 'edited.sav') =>
    putBackCommand({
      shell: 'windows',
      saveRoot: s.root,
      mirrorRoot: s.mirror,
      slotId: '1',
      files: [{ downloaded: file, target: 'game_data.sav' }],
      loadedMtime: loaded,
      newMtime: 1795700000,
      downloadsDir: s.dl,
    })

  it('copies, stamps and mirrors when unchanged', () => {
    const s = setup()
    expect(run(cmd(s, 1795604983_000))).toBe(MSG.done)
    expect(readFileSync(join(s.root, '1', 'game_data.sav'), 'utf8')).toBe('new')
    expect(readFileSync(join(s.mirror, '1', 'game_data.sav'), 'utf8')).toBe('new')
    expect(Math.floor(statSync(join(s.root, '1', 'game_data.sav')).mtimeMs / 1000)).toBe(1795700000)
  })

  it('refuses when the game saved again', () => {
    const s = setup()
    expect(run(cmd(s, 1795600000_000))).toBe(MSG.stopped)
    expect(readFileSync(join(s.root, '1', 'game_data.sav'), 'utf8')).toBe('old')
  })

  it('refuses when the download is missing (no false "Done")', () => {
    const s = setup()
    expect(run(cmd(s, 1795604983_000, 'missing.sav'))).toBe(MSG.noDownload)
    expect(readFileSync(join(s.root, '1', 'game_data.sav'), 'utf8')).toBe('old')
  })
})
