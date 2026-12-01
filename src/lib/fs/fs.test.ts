import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, utimesSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { groupSaveFolders, type InputFile } from './folder'
import { putBackCommand, readBackupZip, cleanPastedPath, MSG } from './export'
import { resolveSaveRoot } from '../platforms'
import { zipSync } from 'fflate'

const f = (path: string): InputFile => ({ path, file: new File(['x'], path.split('/').pop()!) })

describe('groupSaveFolders', () => {
  it('finds slots in a picked "save" folder and ignores port copies and foreign files', () => {
    const folders = groupSaveFolders([
      f('save/0/game_data.sav'), f('save/0/caption.sav'), f('save/0/caption.jpg'), f('save/0/game_data_bak.sav'),
      f('save/1/game_data.sav'), f('save/1/caption.sav'),
      f('save/option.sav'), f('save/pict_book/Enemy_Lynel_Junior.jpg'),
    ])
    expect(folders).toHaveLength(1)
    expect(folders[0]).toMatchObject({ pickedName: 'save', rootDir: 'save' })
    expect(folders[0].slots.map((s) => s.id)).toEqual(['0', '1'])
    expect(folders[0].pictBook.has('enemy_lynel_junior')).toBe(true)
  })

  it('ignores save.work / save-backups when the title folder is picked', () => {
    const folders = groupSaveFolders([
      f('01007EF00011E000/save/0/game_data.sav'),
      f('01007EF00011E000/save.work/0/game_data.sav'),
      f('01007EF00011E000/save-backups/2026-11-28 start/save/0/game_data.sav'),
    ])
    expect(folders).toHaveLength(1)
    expect(folders[0].rootDir).toBe('01007EF00011E000/save')
  })

  it('pairs Ryujinx committed and working copies', () => {
    const folders = groupSaveFolders([f('save/0000000000000004/0/1/game_data.sav'), f('save/0000000000000004/1/1/game_data.sav')])
    expect(folders).toHaveLength(1)
    expect(folders[0]).toMatchObject({ rootDir: 'save/0000000000000004/0', mirrorRootDir: 'save/0000000000000004/1' })
  })

  it('accepts a lone game_data.sav', () => {
    const folders = groupSaveFolders([f('game_data.sav')])
    expect(folders[0].slots[0]).toMatchObject({ id: '', dir: '' })
  })
})

describe('resolveSaveRoot', () => {
  it('maps picked folders back to absolute paths', () => {
    const nx = '~/Library/Application Support/nxnative/01007EF00011E000/save'
    expect(resolveSaveRoot(nx, 'save', 'save')).toBe(nx)
    expect(resolveSaveRoot(nx, '01007EF00011E000', '01007EF00011E000/save')).toBe(nx)
    const mng = '~/Library/Application Support/MacNativeGames/BotW/profile/save'
    expect(resolveSaveRoot(mng, 'save', 'save/0123456789abcdef0123456789abcdef')).toBe(mng + '/0123456789abcdef0123456789abcdef')
    expect(resolveSaveRoot('%APPDATA%\\Ryujinx\\bis\\user\\save', 'save', 'save/0000000000000004/0')).toBe('%APPDATA%\\Ryujinx\\bis\\user\\save\\0000000000000004\\0')
    expect(resolveSaveRoot(nx, 'Desktop', 'Desktop/save')).toBeNull()
  })
})

describe('cleanPastedPath', () => {
  it('cleans what people paste', () => {
    expect(cleanPastedPath('  "C:\\Users\\me\\AppData\\Roaming\\Ryujinx\\bis\\user\\save\\"  ')).toBe('C:\\Users\\me\\AppData\\Roaming\\Ryujinx\\bis\\user\\save')
    expect(cleanPastedPath('/Users/me/Library/Application\\ Support/nxnative/01007EF00011E000/save/')).toBe('/Users/me/Library/Application Support/nxnative/01007EF00011E000/save')
    expect(cleanPastedPath('~\\Downloads')).toBe('~\\Downloads')
    expect(cleanPastedPath("'/tmp/a b'")).toBe('/tmp/a b')
  })
})

describe('readBackupZip', () => {
  it('reads slot folders from a backup', () => {
    const zip = zipSync({ '1/game_data.sav': new Uint8Array([1]), '1/caption.sav': new Uint8Array([2]), 'README.txt': new Uint8Array([3]) })
    expect(readBackupZip(zip).slots).toEqual([{ id: '1', files: { 'game_data.sav': new Uint8Array([1]), 'caption.sav': new Uint8Array([2]) } }])
  })
})

describe.skipIf(process.platform === 'win32')('putBackCommand (real shell)', () => {
  const setup = () => {
    const home = mkdtempSync(join(tmpdir(), 'botw-home-'))
    const root = join(home, 'Library/Application Support/nxnative/01007EF00011E000/save')
    mkdirSync(join(root, '1'), { recursive: true })
    mkdirSync(join(home, 'Downloads'))
    writeFileSync(join(root, '1/game_data.sav'), 'old')
    utimesSync(join(root, '1/game_data.sav'), 1795604983, 1795604983)
    writeFileSync(join(home, 'Downloads/BotW-slot1-edited.sav'), 'new')
    return { home, root }
  }
  const shell = process.platform === 'darwin' ? 'mac' : 'linux'
  const cmd = (mtime: number) =>
    putBackCommand({
      shell,
      saveRoot: '~/Library/Application Support/nxnative/01007EF00011E000/save',
      slotId: '1',
      files: [{ downloaded: 'BotW-slot1-edited.sav', target: 'game_data.sav' }],
      loadedMtime: mtime,
      newMtime: 1795700000,
    })

  it('copies when the save is unchanged', () => {
    const { home, root } = setup()
    const out = execFileSync('/bin/sh', ['-c', cmd(1795604983_000)], { env: { HOME: home, PATH: process.env.PATH } }).toString()
    expect(out).toContain('Done')
    expect(readFileSync(join(root, '1/game_data.sav'), 'utf8')).toBe('new')
    // stamped with the known time, so the next save from the editor can be checked again
    expect(Math.floor(statSync(join(root, '1/game_data.sav')).mtimeMs / 1000)).toBe(1795700000)
  })

  it('says so when the downloaded file is missing', () => {
    const { home, root } = setup()
    const c = putBackCommand({ shell, saveRoot: '~/Library/Application Support/nxnative/01007EF00011E000/save', slotId: '1', files: [{ downloaded: 'nope.sav', target: 'game_data.sav' }], loadedMtime: 1795604983_000 })
    const out = execFileSync('/bin/sh', ['-c', c], { env: { HOME: home, PATH: process.env.PATH } }).toString().trim()
    expect(out).toBe(MSG.noDownload)
    expect(readFileSync(join(root, '1/game_data.sav'), 'utf8')).toBe('old')
  })

  it('says so when the save folder path is wrong', () => {
    const { home } = setup()
    const c = putBackCommand({ shell, saveRoot: '~/Library/Application Support/wrong', slotId: '1', files: [{ downloaded: 'BotW-slot1-edited.sav', target: 'game_data.sav' }], loadedMtime: 1795604983_000 })
    const out = execFileSync('/bin/sh', ['-c', c], { env: { HOME: home, PATH: process.env.PATH } }).toString().trim()
    expect(out).toBe(MSG.noSlot)
  })

  it('handles awkward folder names', () => {
    const home = mkdtempSync(join(tmpdir(), "botw 'q' $x `y`-"))
    const root = join(home, "my saves/it's \"here\" $HOME")
    mkdirSync(join(root, '2'), { recursive: true })
    mkdirSync(join(home, 'Downloads'))
    writeFileSync(join(root, '2/game_data.sav'), 'old')
    writeFileSync(join(home, 'Downloads/e.sav'), 'new')
    const c = putBackCommand({ shell, saveRoot: root, slotId: '2', files: [{ downloaded: 'e.sav', target: 'game_data.sav' }], downloadsDir: join(home, 'Downloads') })
    const out = execFileSync('/bin/sh', ['-c', c], { env: { HOME: '/nonexistent', PATH: process.env.PATH } }).toString().trim()
    expect(out).toBe(MSG.done)
    expect(readFileSync(join(root, '2/game_data.sav'), 'utf8')).toBe('new')
  })

  it('runs in zsh too (default macOS Terminal shell)', () => {
    const { home, root } = setup()
    try {
      execFileSync('zsh', ['-c', 'true'])
    } catch {
      return
    }
    const out = execFileSync('zsh', ['-c', cmd(1795604983_000)], { env: { HOME: home, PATH: process.env.PATH } }).toString()
    expect(out).toContain('Done')
    expect(readFileSync(join(root, '1/game_data.sav'), 'utf8')).toBe('new')
  })

  it('refuses when the game saved again', () => {
    const { home, root } = setup()
    const out = execFileSync('/bin/sh', ['-c', cmd(1795600000_000)], { env: { HOME: home, PATH: process.env.PATH } }).toString()
    expect(out).toContain('Stopped')
    expect(readFileSync(join(root, '1/game_data.sav'), 'utf8')).toBe('old')
  })
})
