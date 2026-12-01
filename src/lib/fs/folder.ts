/**
 * Turns whatever the player gave us (a picked folder, dropped files, a single file) into save slots.
 * Works on plain File objects so it runs in every browser. A FileSystemDirectoryHandle is kept only
 * when the browser gave one (Chrome-family picker on folders Chrome allows), which enables writing
 * back in place.
 */

export interface InputFile {
  /** Path relative to what the player picked, using "/" (e.g. "save/1/game_data.sav"). */
  path: string
  file: File
}

export interface SlotEntry {
  /** Folder name, usually "0".."5"; "" when a lone game_data.sav was opened. */
  id: string
  /** Folder path relative to the pick, e.g. "save/1". */
  dir: string
  gameData: File
  caption?: File
  captionJpg?: File
  dirHandle?: FileSystemDirectoryHandle
  mirrorDirHandle?: FileSystemDirectoryHandle
}

export interface SaveFolder {
  /** Name of the folder the player picked (first path segment), used to build "put it back" paths. */
  pickedName: string
  /** Path of the save root relative to the pick ("" when the pick *is* the save root). */
  rootDir: string
  slots: SlotEntry[]
  /** pict_book/<actor>.jpg photos, shared by all slots. */
  pictBook: Map<string, File>
  rootHandle?: FileSystemDirectoryHandle
  /**
   * Ryujinx keeps a committed copy (".../0") and a working copy (".../1") of every save. We show the
   * committed one and also write the working one so both stay identical.
   */
  mirrorRootDir?: string
}

/** Folders that belong to ports/emulators and hold stale copies, never the live save. */
const IGNORED_DIRS = new Set(['save.work', 'save-backups', 'backups', 'temp', 'pso_archive', 'album', 'tracker', '__MACOSX'])

const isIgnored = (path: string) => path.split('/').some((seg) => IGNORED_DIRS.has(seg) || seg.startsWith('.'))

function dirname(path: string) {
  const i = path.lastIndexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}

function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

export function groupSaveFolders(files: InputFile[]): SaveFolder[] {
  const byDir = new Map<string, Map<string, File>>()
  for (const f of files) {
    const p = f.path.replace(/\\/g, '/').replace(/^\/+/, '')
    const dir = dirname(p)
    if (!byDir.has(dir)) byDir.set(dir, new Map())
    byDir.get(dir)!.set(basename(p).toLowerCase(), f.file)
  }

  const roots = new Map<string, SaveFolder>()
  for (const [dir, names] of byDir) {
    const gameData = names.get('game_data.sav')
    if (!gameData || isIgnored(dir)) continue
    const rootDir = dirname(dir)
    const id = basename(dir)
    if (!roots.has(rootDir)) {
      const pickedName = (rootDir || dir).split('/')[0] ?? ''
      roots.set(rootDir, { pickedName, rootDir, slots: [], pictBook: new Map() })
    }
    roots.get(rootDir)!.slots.push({
      id,
      dir,
      gameData,
      caption: names.get('caption.sav'),
      captionJpg: names.get('caption.jpg'),
    })
  }

  for (const root of roots.values()) {
    const pb = byDir.get(root.rootDir ? `${root.rootDir}/pict_book` : 'pict_book')
    if (pb) for (const [name, file] of pb) if (name.endsWith('.jpg')) root.pictBook.set(name.replace(/\.jpg$/, ''), file)
    root.slots.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
  }
  for (const dir of [...roots.keys()]) {
    if (!dir.endsWith('/1')) continue
    const committed = roots.get(dir.slice(0, -1) + '0')
    if (committed) {
      committed.mirrorRootDir = dir
      roots.delete(dir)
    }
  }
  // Most slots first: the real save root beats stray copies.
  return [...roots.values()].sort((a, b) => b.slots.length - a.slots.length)
}

/** <input type=file webkitdirectory> / multiple files. */
export function filesFromInput(list: FileList | File[]): InputFile[] {
  return Array.from(list).map((file) => ({ path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, file }))
}

/** Drag-and-drop: walks dropped folders with the (widely supported) entries API. */
export async function filesFromDrop(dt: DataTransfer): Promise<InputFile[]> {
  const entries: FileSystemEntry[] = []
  for (const item of Array.from(dt.items)) {
    const e = item.kind === 'file' ? item.webkitGetAsEntry?.() : null
    if (e) entries.push(e)
  }
  if (!entries.length) return filesFromInput(dt.files)
  const out: InputFile[] = []
  await Promise.all(entries.map((e) => walkEntry(e, '', out)))
  return out
}

const RELEVANT = /(^|\/)(game_data\.sav|caption\.sav|caption\.jpg)$|(^|\/)pict_book\/[^/]+\.jpg$/i

async function walkEntry(entry: FileSystemEntry, prefix: string, out: InputFile[], depth = 0): Promise<void> {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name
  if (entry.isFile) {
    if (!RELEVANT.test(path)) return
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
    out.push({ path, file })
    return
  }
  if (depth > 8 || IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) return
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const children: FileSystemEntry[] = []
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
    if (!batch.length) break
    children.push(...batch)
  }
  await Promise.all(children.map((c) => walkEntry(c, path, out, depth + 1)))
}

// ---- File System Access API (Chrome-family, optional) ------------------------------------------

type DirPicker = (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>

export function canPickWritableFolder(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

/** Opens a folder with write access. Throws AbortError if cancelled, SecurityError if Chrome blocks the folder. */
export async function pickWritableFolder(): Promise<SaveFolder[]> {
  const picker = (window as unknown as { showDirectoryPicker: DirPicker }).showDirectoryPicker
  const root = await picker({ mode: 'readwrite', id: 'botw-save' })
  const files: InputFile[] = []
  const handles = new Map<string, FileSystemDirectoryHandle>()
  await walkHandle(root, root.name, files, handles)
  const folders = groupSaveFolders(files)
  for (const f of folders) {
    f.rootHandle = handles.get(f.rootDir || f.pickedName)
    for (const s of f.slots) {
      s.dirHandle = handles.get(s.dir)
      if (f.mirrorRootDir) s.mirrorDirHandle = handles.get(`${f.mirrorRootDir}/${s.id}`)
    }
  }
  return folders
}

async function walkHandle(
  dir: FileSystemDirectoryHandle,
  path: string,
  out: InputFile[],
  handles: Map<string, FileSystemDirectoryHandle>,
  depth = 0,
): Promise<void> {
  handles.set(path, dir)
  // `values()` is not in every TS DOM lib yet.
  const it = (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()
  for await (const h of it) {
    const p = `${path}/${h.name}`
    if (h.kind === 'file') {
      if (RELEVANT.test(p)) out.push({ path: p, file: await (h as FileSystemFileHandle).getFile() })
    } else if (depth < 8 && !IGNORED_DIRS.has(h.name) && !h.name.startsWith('.')) {
      await walkHandle(h as FileSystemDirectoryHandle, p, out, handles, depth + 1)
    }
  }
}

export class SaveChangedError extends Error {}

/** Writes game_data.sav in place, refusing if the game saved since we loaded the file. */
export async function writeInPlace(slot: SlotEntry, bytes: Uint8Array, loadedMtime: number): Promise<void> {
  if (!slot.dirHandle) throw new Error('This folder was opened read-only.')
  const fh = await slot.dirHandle.getFileHandle('game_data.sav')
  const current = await fh.getFile()
  if (current.lastModified !== loadedMtime || current.size !== bytes.length) {
    throw new SaveChangedError('The game saved again after you opened this file. Reload the folder first.')
  }
  for (const dir of [slot.dirHandle, slot.mirrorDirHandle]) {
    if (!dir) continue
    const w = await (await dir.getFileHandle('game_data.sav', { create: dir !== slot.dirHandle })).createWritable()
    await w.write(bytes as unknown as ArrayBuffer)
    await w.close()
  }
}
