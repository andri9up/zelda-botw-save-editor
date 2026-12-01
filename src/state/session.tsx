import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GameData, SaveFormatError } from '../lib/save/gamedata'
import { pickSaveTime, readCaption, readSlotStats, trimJpeg, type CaptionInfo, type SlotStats } from '../lib/save/slot'
import { groupSaveFolders, type InputFile, type SaveFolder, type SlotEntry } from '../lib/fs/folder'

export interface LoadedSlot {
  key: string
  entry: SlotEntry
  folder: SaveFolder
  /** game_data.sav exactly as read from disk when the folder was opened (used for the backup zip). */
  originalBytes?: Uint8Array
  /** Current on-disk content as far as we know (updated after a save). */
  bytes?: Uint8Array
  gd?: GameData
  caption?: CaptionInfo
  stats?: SlotStats
  thumbUrl?: string
  /** File time of game_data.sav when loaded (for "changed since load" checks). */
  mtime: number
  /** Real save time if known, else file time. */
  when: number
  whenSource: 'caption' | 'file'
  error?: string
  /** This editor already replaced the file on disk (so the picked File object is stale on purpose). */
  savedByEditor?: boolean
  /** Put back by hand: file time unknown, the folder must be reopened before saving again. */
  needsReload?: boolean
}

interface SessionState {
  slot: LoadedSlot
  /** What is on disk (as far as we know): the loaded file, or the last file we saved. */
  original: GameData
  gd: GameData
  history: { label: string; bytes: Uint8Array }[]
  future: { label: string; bytes: Uint8Array }[]
  /** history.length at the moment of the last save (0 = loaded state). Can go negative when old history is trimmed. */
  savedPos: number
  savedOnce: boolean
  /** The file was put back by hand, so its file time is unknown: the folder must be reopened before saving again. */
  needsReload: boolean
}

export interface EditSession extends SessionState {
  /** True when the current data differs from what is on disk. */
  dirty: boolean
  /** Human labels of the edits not saved yet (empty when not dirty). */
  changes: string[]
  /** A backup zip of this slot's original files was already downloaded in this browser session. */
  backupDone: boolean
}

const HISTORY_LIMIT = 200

function derive(s: SessionState, backups: Set<string>): EditSession {
  const dirty = !s.gd.equals(s.original)
  let changes: string[] = []
  if (dirty) {
    if (s.savedPos >= 0 && s.history.length >= s.savedPos) changes = s.history.slice(s.savedPos).map((h) => h.label)
    if (!changes.length) changes = ['Went back past your last save (undo)']
  }
  return { ...s, dirty, changes, backupDone: backups.has(s.slot.key) }
}

interface Toast {
  id: number
  text: ReactNode
  kind: 'info' | 'error'
}

interface SessionApi {
  folders: SaveFolder[]
  slots: LoadedSlot[]
  loading: boolean
  loadFiles: (files: InputFile[] | SaveFolder[]) => Promise<number>
  clear: () => void
  session: EditSession | null
  openSlot: (slot: LoadedSlot) => void
  closeSlot: () => void
  /** Applies a mutation to a copy of the current save and records it for undo. */
  edit: (label: string, fn: (gd: GameData) => void) => boolean
  undo: () => void
  redo: () => void
  /**
   * After the edited file was written / put back. `bytes` is exactly what was written or downloaded;
   * `newMtime` (ms) the file time it now has, if known (unknown = put back by hand).
   */
  markSaved: (opts: { bytes: Uint8Array; newMtime?: number }) => void
  markBackupDone: () => void
  toast: (text: ReactNode, kind?: Toast['kind']) => void
  toasts: Toast[]
}

const Ctx = createContext<SessionApi | null>(null)

export function useSession(): SessionApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSession outside provider')
  return v
}

async function loadSlot(entry: SlotEntry, folder: SaveFolder): Promise<LoadedSlot> {
  const base: LoadedSlot = {
    key: `${folder.rootDir}|${entry.dir}`,
    entry,
    folder,
    mtime: entry.gameData.lastModified,
    when: entry.gameData.lastModified,
    whenSource: 'file',
  }
  try {
    const bytes = new Uint8Array(await entry.gameData.arrayBuffer())
    const gd = GameData.parse(bytes)
    const out: LoadedSlot = { ...base, originalBytes: bytes, bytes, gd, stats: readSlotStats(gd) }
    if (entry.caption) {
      try {
        const caption = readCaption(new Uint8Array(await entry.caption.arrayBuffer()))
        out.caption = caption
        const when = pickSaveTime(caption, entry.gameData.lastModified)
        if (when) {
          out.when = when
          out.whenSource = 'caption'
        }
        if (entry.captionJpg) {
          const jpg = trimJpeg(new Uint8Array(await entry.captionJpg.arrayBuffer()), caption.pictureSize)
          out.thumbUrl = URL.createObjectURL(new Blob([jpg as unknown as ArrayBuffer], { type: 'image/jpeg' }))
        }
      } catch {
        /* a broken caption only costs us the nice summary */
      }
    }
    return out
  } catch (e) {
    const msg = e instanceof SaveFormatError ? e.message : 'Could not read this file.'
    return { ...base, error: msg }
  }
}

/** True while any modal dialog is open (global shortcuts must not change the save behind it). */
const dialogOpen = () => !!document.querySelector('[role="dialog"]')

export function SessionProvider({ children }: { children: ReactNode }) {
  const [folders, setFolders] = useState<SaveFolder[]>([])
  const [slots, setSlots] = useState<LoadedSlot[]>([])
  const [loading, setLoading] = useState(false)
  const [raw, setRaw] = useState<SessionState | null>(null)
  const [backups, setBackups] = useState<Set<string>>(() => new Set())
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const rawRef = useRef(raw)
  rawRef.current = raw

  const commit = useCallback((next: SessionState | null) => {
    rawRef.current = next
    setRaw(next)
  }, [])

  const toast = useCallback((text: ReactNode, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, text, kind }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500)
  }, [])

  const revoke = (list: LoadedSlot[]) => list.forEach((s) => s.thumbUrl && URL.revokeObjectURL(s.thumbUrl))

  const loadFiles = useCallback(
    async (input: InputFile[] | SaveFolder[]) => {
      setLoading(true)
      try {
        const found = (input.length && 'slots' in input[0] ? input : groupSaveFolders(input as InputFile[])) as SaveFolder[]
        const loaded = (await Promise.all(found.flatMap((f) => f.slots.map((s) => loadSlot(s, f))))).filter(
          // Other games' saves (Ryujinx "save" folder holds every game) are dropped silently.
          (s) => !s.error || s.entry.gameData.size > 800_000,
        )
        loaded.sort((a, b) => Number(!!a.error) - Number(!!b.error) || b.when - a.when)
        setSlots((old) => {
          revoke(old)
          return loaded
        })
        setFolders(found.filter((f) => loaded.some((s) => s.folder === f)))
        setBackups(new Set())
        commit(null)
        return loaded.length
      } finally {
        setLoading(false)
      }
    },
    [commit],
  )

  const clear = useCallback(() => {
    setSlots((old) => {
      revoke(old)
      return []
    })
    setFolders([])
    commit(null)
  }, [commit])

  const openSlot = useCallback(
    (slot: LoadedSlot) => {
      if (!slot.gd) return
      commit({
        slot,
        original: slot.gd,
        gd: slot.gd.clone(),
        history: [],
        future: [],
        savedPos: 0,
        savedOnce: !!slot.savedByEditor,
        needsReload: !!slot.needsReload,
      })
    },
    [commit],
  )

  const closeSlot = useCallback(() => commit(null), [commit])

  const edit = useCallback(
    (label: string, fn: (gd: GameData) => void) => {
      const s = rawRef.current
      if (!s) return false
      const next = s.gd.clone()
      try {
        fn(next)
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error')
        return false
      }
      if (next.equals(s.gd)) return false
      let history = [...s.history, { label, bytes: s.gd.bytes }]
      let savedPos = s.savedPos
      if (history.length > HISTORY_LIMIT) {
        const drop = history.length - HISTORY_LIMIT
        history = history.slice(drop)
        savedPos -= drop
      }
      commit({ ...s, gd: next, history, future: [], savedPos })
      return true
    },
    [toast, commit],
  )

  const undo = useCallback(() => {
    const s = rawRef.current
    if (!s || !s.history.length) return
    const last = s.history[s.history.length - 1]
    commit({
      ...s,
      gd: GameData.parse(last.bytes),
      history: s.history.slice(0, -1),
      future: [{ label: last.label, bytes: s.gd.bytes }, ...s.future],
    })
    toast(`Undid: ${last.label}`)
  }, [toast, commit])

  const redo = useCallback(() => {
    const s = rawRef.current
    if (!s || !s.future.length) return
    const [next, ...rest] = s.future
    commit({
      ...s,
      gd: GameData.parse(next.bytes),
      history: [...s.history, { label: next.label, bytes: s.gd.bytes }],
      future: rest,
    })
  }, [commit])

  const markBackupDone = useCallback(() => {
    const s = rawRef.current
    if (s) setBackups((b) => new Set(b).add(s.slot.key))
  }, [])

  const markSaved = useCallback(
    ({ bytes, newMtime }: { bytes: Uint8Array; newMtime?: number }) => {
      const s = rawRef.current
      if (!s) return
      const saved = GameData.parse(bytes)
      const slot: LoadedSlot = {
        ...s.slot,
        mtime: newMtime ?? s.slot.mtime,
        bytes,
        gd: saved,
        stats: readSlotStats(saved),
        savedByEditor: true,
        needsReload: newMtime === undefined,
      }
      // Keep the save list in sync so reopening this slot shows the saved data.
      setSlots((list) => list.map((x) => (x.key === slot.key ? slot : x)))
      setBackups((b) => new Set(b).add(slot.key))
      // savedPos = where `bytes` sits in history (the current state when saving).
      commit({ ...s, slot, original: saved, savedPos: s.history.length, savedOnce: true, needsReload: newMtime === undefined })
    },
    [commit],
  )

  // Undo / redo shortcuts while editing (not inside text inputs, not while a dialog is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select') || dialogOpen()) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  const session = useMemo(() => (raw ? derive(raw, backups) : null), [raw, backups])
  const sessionRef = useRef(session)
  sessionRef.current = session

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (sessionRef.current?.dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBefore)
    return () => window.removeEventListener('beforeunload', onBefore)
  }, [])

  const api = useMemo<SessionApi>(
    () => ({ folders, slots, loading, loadFiles, clear, session, openSlot, closeSlot, edit, undo, redo, markSaved, markBackupDone, toast, toasts }),
    [folders, slots, loading, loadFiles, clear, session, openSlot, closeSlot, edit, undo, redo, markSaved, markBackupDone, toast, toasts],
  )
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}
