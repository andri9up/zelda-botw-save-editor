import { zipSync, unzipSync } from 'fflate'
import type { SlotEntry } from './folder'

export function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function downloadBytes(bytes: Uint8Array, name: string, type = 'application/octet-stream') {
  const blob = new Blob([bytes as unknown as ArrayBuffer], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const slotLabel = (slot: SlotEntry) => (slot.id ? `slot${slot.id}` : 'save')

export function editedFileName(slot: SlotEntry, when = new Date()) {
  return `BotW-${slotLabel(slot)}-edited-${stamp(when)}.sav`
}

/**
 * Zip of the slot's original files, laid out as "<slot>/<file>" so it can be restored as-is.
 * `original` is the game_data.sav as it was when the folder was opened (File objects can become
 * unreadable once the file changes on disk, so we never re-read it here).
 */
export async function makeBackupZip(slot: SlotEntry, original: Uint8Array, loadedMtime: number): Promise<{ name: string; bytes: Uint8Array }> {
  const folder = slot.id || 'save'
  const files: Record<string, Uint8Array> = {}
  files[`${folder}/game_data.sav`] = original
  for (const [name, file] of [['caption.sav', slot.caption], ['caption.jpg', slot.captionJpg]] as const) {
    if (!file) continue
    try {
      files[`${folder}/${name}`] = new Uint8Array(await file.arrayBuffer())
    } catch {
      /* optional picture/info; skip if the browser can no longer read it */
    }
  }
  files['README.txt'] = new TextEncoder().encode(
    [
      'Breath of the Wild save backup made by BotW Save Editor.',
      `Slot folder: ${folder}`,
      `Original file time: ${new Date(loadedMtime).toString()}`,
      '',
      'To restore: open the editor > Restore backup, or copy the files inside the',
      `"${folder}" folder back into the same slot folder of your save.`,
    ].join('\n'),
  )
  return { name: `BotW-backup-${slotLabel(slot)}-${stamp()}.zip`, bytes: zipSync(files, { level: 6 }) }
}

export interface BackupContents {
  slots: { id: string; files: Record<string, Uint8Array> }[]
}

export function readBackupZip(bytes: Uint8Array): BackupContents {
  return backupFromFiles(unzipSync(bytes))
}

/** Same as readBackupZip for an already unzipped backup folder (Safari unzips downloads by itself). */
export function backupFromFiles(all: Record<string, Uint8Array>): BackupContents {
  const slots = new Map<string, Record<string, Uint8Array>>()
  for (const [path, data] of Object.entries(all)) {
    const parts = path.split('/').filter(Boolean)
    if (parts.length < 2) continue
    const name = parts[parts.length - 1].toLowerCase()
    if (!['game_data.sav', 'caption.sav', 'caption.jpg'].includes(name)) continue
    const id = parts[parts.length - 2]
    if (!slots.has(id)) slots.set(id, {})
    slots.get(id)![name] = data
  }
  return { slots: [...slots.entries()].filter(([, f]) => f['game_data.sav']).map(([id, files]) => ({ id, files })) }
}

// ---- "put it back" commands ----------------------------------------------------------------------

export type ShellKind = 'mac' | 'linux' | 'windows'

const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`
// PowerShell also ends single-quoted strings at the typographic single quotes U+2018..U+201B.
const psQuote = (s: string) => `'${s.replace(/['\u2018\u2019\u201A\u201B]/g, (q) => q + q)}'`

/**
 * Cleans a path the player pasted: surrounding quotes (Windows "Copy as path"), backslash-escaped
 * spaces (dragging a folder into Terminal), file:// prefixes and trailing slashes.
 */
export function cleanPastedPath(raw: string): string {
  let p = raw.trim()
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) p = p.slice(1, -1).trim()
  if (p.startsWith('file://')) p = decodeURIComponent(p.slice(7))
  // Terminal drag-and-drop escapes spaces as "\ "; only unescape POSIX-style paths, never Windows ones.
  if (p.startsWith('/') || p.startsWith('~/')) p = p.replace(/\\(.)/g, '$1')
  p = p.replace(/[\\/]+$/, '')
  return p
}

/** Expands a leading "~" ("$HOME" in sh). */
function shPath(p: string) {
  return p === '~' ? '"$HOME"' : p.startsWith('~/') ? `"$HOME"/${shQuote(p.slice(2))}` : shQuote(p)
}

function psPath(p: string) {
  const win = p.replace(/\//g, '\\')
  if (win.startsWith('%APPDATA%\\')) return `(Join-Path $env:APPDATA ${psQuote(win.slice(10))})`
  if (win.startsWith('%LOCALAPPDATA%\\')) return `(Join-Path $env:LOCALAPPDATA ${psQuote(win.slice(15))})`
  if (win.startsWith('~\\')) return `(Join-Path $env:USERPROFILE ${psQuote(win.slice(2))})`
  return psQuote(win)
}

export interface PutBackInput {
  shell: ShellKind
  /** Save root folder (the one that contains the 0..5 slot folders), or the slot folder when slotId is "". */
  saveRoot: string
  slotId: string
  /** Downloaded file name → name inside the slot folder (usually "game_data.sav"). */
  files: { downloaded: string; target: string }[]
  /**
   * File time (ms) of the game_data.sav we loaded. When set, the command refuses to overwrite if
   * the file changed since (the game saved again). Omit for restores.
   */
  loadedMtime?: number
  /** Unix seconds to stamp on the new game_data.sav, so the next save can be checked the same way. */
  newMtime?: number
  downloadsDir?: string
  /** Ryujinx working copy root, written too. */
  mirrorRoot?: string
}

export const MSG = {
  done: 'Done. Start the game and load this slot.',
  stopped: 'Stopped: the game saved again after you opened it. Open the save folder in the editor again.',
  noSlot: 'Stopped: no save file at that path. Check the save folder path in the editor.',
  noDownload: 'Stopped: the downloaded file is not in your Downloads folder. Check the Downloads path in the editor.',
  failed: 'Stopped: copying failed. Nothing was changed.',
}

/**
 * A copy-paste command that puts the downloaded file(s) into the slot folder. It checks that the
 * downloaded files and the slot exist, and with `loadedMtime` that the game did not save again
 * after the editor loaded the slot. It prints exactly one of the MSG lines.
 */
export function putBackCommand(i: PutBackInput): string {
  const root = cleanPastedPath(i.saveRoot)
  const check = i.loadedMtime !== undefined ? Math.floor(i.loadedMtime / 1000) : null
  const stampIt = i.newMtime !== undefined && i.files.some((f) => f.target === 'game_data.sav')
  const mirror = i.mirrorRoot ? cleanPastedPath(i.mirrorRoot) : null

  if (i.shell === 'windows') {
    const dl = cleanPastedPath(i.downloadsDir ?? '~\\Downloads')
    const L: string[] = ["$ErrorActionPreference = 'Stop'"]
    L.push(i.slotId ? `$slot = Join-Path ${psPath(root)} ${psQuote(i.slotId)}` : `$slot = ${psPath(root)}`)
    if (mirror) L.push(`$mirror = Join-Path ${psPath(mirror)} ${psQuote(i.slotId)}`)
    L.push(`$src = @(${i.files.map((f) => `(Join-Path ${psPath(dl)} ${psQuote(f.downloaded)})`).join(', ')})`)
    L.push(`$dst = @(${i.files.map((f) => psQuote(f.target)).join(', ')})`)
    const body = [
      `for ($k = 0; $k -lt $src.Count; $k++) { Copy-Item -LiteralPath $src[$k] -Destination (Join-Path $slot $dst[$k]) -Force }`,
      ...(stampIt ? [`(Get-Item -LiteralPath (Join-Path $slot 'game_data.sav')).LastWriteTimeUtc = [DateTimeOffset]::FromUnixTimeSeconds(${i.newMtime}).UtcDateTime`] : []),
      ...(mirror ? [`for ($k = 0; $k -lt $src.Count; $k++) { Copy-Item -LiteralPath $src[$k] -Destination (Join-Path $mirror $dst[$k]) -Force }`] : []),
      `Write-Host '${MSG.done}'`,
    ].join('; ')
    const guard = [
      `if (-not (Test-Path -LiteralPath (Join-Path $slot 'game_data.sav'))) { Write-Host '${MSG.noSlot}' }`,
      `elseif (@($src | Where-Object { -not (Test-Path -LiteralPath $_) }).Count -gt 0) { Write-Host '${MSG.noDownload}' }`,
      ...(check !== null
        ? [`elseif ([DateTimeOffset]::new((Get-Item -LiteralPath (Join-Path $slot 'game_data.sav')).LastWriteTimeUtc).ToUnixTimeSeconds() -ne ${check}) { Write-Host '${MSG.stopped}' }`]
        : []),
      `else { try { ${body} } catch { Write-Host '${MSG.failed}' $_.Exception.Message } }`,
    ].join(' ')
    L.push(guard)
    return L.join('; ')
  }

  const dl = cleanPastedPath(i.downloadsDir ?? '~/Downloads')
  const P: string[] = [`d=${i.slotId ? `${shPath(root)}/${shQuote(i.slotId)}` : shPath(root)}`]
  const srcs = i.files.map((f) => shPath(`${dl}/${f.downloaded}`))
  const copies = i.files.map((f, k) => `cp ${srcs[k]} "$d"/${shQuote(f.target)}`)
  if (stampIt) {
    // Stamp in UTC so daylight-saving changes can't shift it by an hour.
    copies.push(
      i.shell === 'mac'
        ? `touch -d "$(date -u -r ${i.newMtime} +%Y-%m-%dT%H:%M:%SZ)" "$d/game_data.sav"`
        : `touch -d @${i.newMtime} "$d/game_data.sav"`,
    )
  }
  if (mirror) copies.push(...i.files.map((f) => `cp "$d"/${shQuote(f.target)} ${shPath(mirror)}/${shQuote(i.slotId)}/${shQuote(f.target)}`))
  const body = `if ${copies.join(' && ')}; then echo "${MSG.done}"; else echo "${MSG.failed}"; fi`
  const statCmd = i.shell === 'mac' ? 'stat -f %m' : 'stat -c %Y'
  const conds = [
    `if [ ! -f "$d/game_data.sav" ]; then echo "${MSG.noSlot}"`,
    `elif ! ls ${srcs.join(' ')} >/dev/null 2>&1; then echo "${MSG.noDownload}"`,
    ...(check !== null ? [`elif [ "$(${statCmd} "$d/game_data.sav")" != "${check}" ]; then echo "${MSG.stopped}"`] : []),
    `else ${body}; fi`,
  ]
  P.push(conds.join('; '))
  return P.join('; ')
}
