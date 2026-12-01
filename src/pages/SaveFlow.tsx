import { useMemo, useState } from 'react'
import { useSession } from '../state/session'
import type { Prefs } from '../state/prefs'
import { Modal, CopyButton, Notice, Tabs } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { downloadBytes, editedFileName, makeBackupZip, putBackCommand, type ShellKind } from '../lib/fs/export'
import { SaveChangedError, writeInPlace } from '../lib/fs/folder'
import { detectOs, platformById, resolveSaveRoot, PLATFORMS } from '../lib/platforms'

type Phase = 'confirm' | 'putback' | 'done'

export function SaveFlow({ prefs, setPrefs, onClose }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; onClose: () => void }) {
  const { session, markBackupDone, markSaved, toast } = useSession()
  const [phase, setPhase] = useState<Phase>('confirm')
  const [closedGame, setClosedGame] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [download, setDownload] = useState<{ name: string; newMtime: number; bytes: Uint8Array } | null>(null)
  const [byHand, setByHand] = useState(false)
  if (!session) return null
  const { slot, gd, changes } = session
  const direct = !!slot.entry.dirHandle

  /** Chrome makes a picked File unreadable once it changes on disk: a cheap "did the game save?" check. */
  const stillUnchanged = async () => {
    if (slot.savedByEditor) return true
    try {
      await slot.entry.gameData.slice(0, 16).arrayBuffer()
      return slot.entry.gameData.lastModified === slot.mtime
    } catch {
      return false
    }
  }

  const getBackup = async () => {
    setBusy(true)
    setError(null)
    try {
      const zip = await makeBackupZip(slot.entry, slot.originalBytes ?? slot.bytes!, slot.mtime)
      downloadBytes(zip.bytes, zip.name, 'application/zip')
      markBackupDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    const bytes = gd.bytes.slice()
    try {
      if (!(await stillUnchanged())) {
        setError('The game saved this slot after you opened the folder, so your edits would be based on an old save. Open the save folder again, then redo your edits.')
        return
      }
      if (direct) {
        await writeInPlace(slot.entry, bytes, slot.mtime)
        const fresh = await (await slot.entry.dirHandle!.getFileHandle('game_data.sav')).getFile()
        markSaved({ bytes, newMtime: fresh.lastModified })
        setPhase('done')
        toast('Saved into your save folder.')
      } else {
        const now = new Date()
        const name = editedFileName(slot.entry, now)
        downloadBytes(bytes, name)
        setDownload({ name, newMtime: Math.floor(now.getTime() / 1000), bytes })
        setPhase('putback')
      }
    } catch (e) {
      if (e instanceof SaveChangedError) setError(e.message)
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={phase === 'putback' ? 'Last step: put the file back' : phase === 'done' ? 'Saved' : 'Save your changes'} onClose={onClose} wide={phase === 'putback'}>
      {phase === 'confirm' && (
        <div className="stack">
          <div className="panel stack-s">
            <strong>
              {changes.length} change{changes.length === 1 ? '' : 's'} to {slot.entry.id ? `slot ${slot.entry.id}` : 'this save'}
            </strong>
            <ul className="muted small" style={{ margin: 0, paddingLeft: 18 }}>
              {changes.slice(-8).map((c, i) => (
                <li key={i}>{c}</li>
              ))}
              {changes.length > 8 && <li>…and {changes.length - 8} more</li>}
            </ul>
          </div>
          <label className="check">
            <input type="checkbox" checked={closedGame} onChange={(e) => setClosedGame(e.target.checked)} />
            <span>
              <strong>I closed the game.</strong> <span className="muted">If the game is running it can overwrite your edited save.</span>
            </span>
          </label>
          <ol className="stack" style={{ margin: 0, paddingLeft: 20 }}>
            <li>
              <div className="row-between">
                <span>
                  <strong>Backup of your original save</strong>
                  <span className="muted small"> · keep it; "Restore backup" puts it back</span>
                </span>
                {session.backupDone ? (
                  <span className="badge badge-done">
                    <Icon name="check" size={14} /> Downloaded
                  </span>
                ) : (
                  <button type="button" className="btn" disabled={!closedGame || busy} onClick={getBackup}>
                    <Icon name="download" /> Download backup
                  </button>
                )}
              </div>
            </li>
            <li>
              <div className="row-between">
                <span>
                  <strong>{direct ? 'Write the edited save into your folder' : 'Edited save file'}</strong>
                  {!direct && <span className="muted small"> · then one command (or simple steps) puts it in place</span>}
                </span>
                <button type="button" className="btn btn-primary" disabled={!closedGame || !session.backupDone || busy} onClick={save}>
                  <Icon name="download" /> {busy ? 'Working…' : direct ? 'Save into folder' : 'Download edited save'}
                </button>
              </div>
            </li>
          </ol>
          {error && <Notice kind="danger">{error}</Notice>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {phase === 'putback' && download && (
        <PutBack
          prefs={prefs}
          setPrefs={setPrefs}
          fileName={download.name}
          newMtime={download.newMtime}
          onDone={(usedCommand) => {
            markSaved({ bytes: download.bytes, newMtime: usedCommand ? download.newMtime * 1000 : undefined })
            setByHand(!usedCommand)
            setPhase('done')
          }}
        />
      )}

      {phase === 'done' && (
        <div className="stack">
          <Notice kind="info">
            Start the game and load this save. Your edits are in. If something looks wrong, use "Restore backup" with the backup zip you downloaded.
          </Notice>
          {byHand ? (
            <Notice kind="warn">
              Because you put the file back by hand, open the save folder here again before making more changes. That way the editor can still tell if the game
              saves in between.
            </Notice>
          ) : (
            <p className="muted">You can keep editing this slot. The next save gives you a new file and command.</p>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

const SHELL_FOR_OS: Record<string, ShellKind> = { macOS: 'mac', Windows: 'windows', Linux: 'linux' }

function PutBack({
  prefs,
  setPrefs,
  fileName,
  newMtime,
  onDone,
}: {
  prefs: Prefs
  setPrefs: (p: Partial<Prefs>) => void
  fileName: string
  newMtime: number
  onDone: (usedCommand: boolean) => void
}) {
  const { session } = useSession()
  const slot = session!.slot
  const folder = slot.folder
  const platform = platformById(prefs.platform)
  const variant = platform?.variants.find((v) => v.os === prefs.os) ?? platform?.variants[0]
  const shell: ShellKind | null = variant?.shell ?? SHELL_FOR_OS[detectOs()] ?? 'mac'
  const isSwitch = platform?.id === 'switch'

  const guessed = useMemo(() => (variant ? resolveSaveRoot(variant.pickPath, folder.pickedName, folder.rootDir) : null), [variant, folder])
  const mirror = useMemo(
    () => (variant && folder.mirrorRootDir ? resolveSaveRoot(variant.pickPath, folder.pickedName, folder.mirrorRootDir) : null),
    [variant, folder],
  )
  const storedKey = `${prefs.platform ?? 'none'}|${folder.rootDir}`
  const lone = !slot.entry.id
  const [root, setRoot] = useState(prefs.customRoot[storedKey] || (lone ? '' : guessed) || '')
  const [downloads, setDownloads] = useState(shell === 'windows' ? '~\\Downloads' : '~/Downloads')
  const [how, setHow] = useState<'command' | 'hand'>(isSwitch || !shell ? 'hand' : 'command')

  const slotId = slot.entry.id
  const cmd =
    shell && root.trim()
      ? putBackCommand({
          shell,
          saveRoot: root.trim(),
          slotId,
          files: [{ downloaded: fileName, target: 'game_data.sav' }],
          loadedMtime: slot.mtime,
          newMtime,
          downloadsDir: downloads.trim() || undefined,
          mirrorRoot: mirror ?? undefined,
        })
      : null

  const terminalHow =
    shell === 'windows'
      ? 'Open PowerShell: press the Windows key, type PowerShell, press Enter.'
      : shell === 'linux'
        ? 'Open a terminal (Ctrl + Alt + T on most systems).'
        : 'Open Terminal: press ⌘ Space, type Terminal, press Return.'

  return (
    <div className="stack">
      <Notice kind="info">
        Your browser downloaded <code>{fileName}</code>
        {session!.backupDone ? ' (and your backup zip)' : ''}. Now copy it into slot folder <strong>{slotId || 'of your save'}</strong>. Browsers
        aren't allowed to write into game folders, so this one step is yours.
      </Notice>

      <Tabs
        label="How to put the file back"
        value={how}
        onChange={setHow}
        tabs={[
          ...(shell && !isSwitch ? [{ id: 'command' as const, label: 'One command (recommended)' }] : []),
          { id: 'hand' as const, label: isSwitch ? 'Copy to your SD card' : 'Do it by hand' },
        ]}
      />

      {how === 'command' && shell && (
        <div className="stack">
          <div className="field">
            <label className="field-label" htmlFor="save-root">
              {lone ? 'The folder that contains this game_data.sav (a slot folder named 0 to 5)' : 'Your save folder (the one with the numbered slot folders)'}
            </label>
            <input
              id="save-root"
              className="input mono"
              value={root}
              placeholder={variant?.pickPath ?? 'Paste the full path of your save folder'}
              onChange={(e) => {
                setRoot(e.target.value)
                setPrefs({ customRoot: { ...prefs.customRoot, [storedKey]: e.target.value } })
              }}
            />
            {guessed && !lone && root.trim() !== guessed && (
              <button
                type="button"
                className="btn btn-s"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => {
                  setRoot(guessed)
                  setPrefs({ customRoot: { ...prefs.customRoot, [storedKey]: '' } })
                }}
              >
                Use the detected path
              </button>
            )}
            {(!guessed || lone) && (
              <span className="field-hint">
                {platform ? '' : 'Tip: pick where you play with "Find my save folder" and this fills in by itself. '}
                {shell === 'mac'
                  ? 'In Finder, right-click the folder, hold Option, choose "Copy … as Pathname", then paste here.'
                  : shell === 'windows'
                    ? 'In File Explorer, click the address bar, copy the path and paste it here.'
                    : 'Copy the folder path from your file manager and paste it here.'}
              </span>
            )}
          </div>
          <details>
            <summary className="muted small" style={{ cursor: 'pointer' }}>
              My downloads go somewhere else
            </summary>
            <div className="field" style={{ marginTop: 8 }}>
              <label className="field-label" htmlFor="dl-dir">
                Downloads folder
              </label>
              <input id="dl-dir" className="input mono" value={downloads} onChange={(e) => setDownloads(e.target.value)} />
            </div>
          </details>
          {cmd ? (
            <>
              <ol className="stack-s" style={{ margin: 0, paddingLeft: 20 }}>
                <li>{terminalHow}</li>
                <li>Copy the command below, paste it, and press {shell === 'mac' ? 'Return' : 'Enter'}.</li>
                <li>
                  It prints <strong>Done</strong>. If it prints a line starting with <em>Stopped</em>, nothing was changed; the line says why (wrong folder, file not in
                  Downloads, or the game saved again).
                </li>
              </ol>
              <div className="code-block">{cmd}</div>
              <div className="row-between">
                <CopyButton text={cmd} label="Copy command" />
                <button type="button" className="btn btn-primary" onClick={() => onDone(true)}>
                  <Icon name="check" /> It said Done
                </button>
              </div>
            </>
          ) : (
            <Notice kind="warn">Paste your save folder path above to get the command.</Notice>
          )}
        </div>
      )}

      {how === 'hand' && (
        <div className="stack">
          <ol className="stack-s" style={{ margin: 0, paddingLeft: 20 }}>
            {isSwitch ? (
              <>
                <li>Open the backup folder you made with JKSV or Checkpoint on your SD card.</li>
                <li>Open the folder named <strong>{slotId}</strong>.</li>
                <li>
                  Replace <code>game_data.sav</code> there with the downloaded <code>{fileName}</code>, renamed to <code>game_data.sav</code>.
                </li>
                <li>Put the SD card back and use Restore in JKSV / Checkpoint.</li>
              </>
            ) : (
              <>
                <li>
                  {lone ? 'Open the folder you took game_data.sav from' : 'Open your save folder'}
                  {root ? ':' : '.'}
                  {root && (
                    <div className="path" style={{ marginTop: 6 }}>
                      <code>{root}</code>
                      <CopyButton text={root} small />
                    </div>
                  )}
                  {detectOs() === 'macOS' && <span className="faint small"> In Finder press ⌘ ⇧ G, paste the path, press Return.</span>}
                </li>
                {slotId && (
                  <li>
                    Open the folder named <strong>{slotId}</strong>.
                  </li>
                )}
                <li>
                  Rename the old <code>game_data.sav</code> to <code>game_data_old.sav</code> (just in case).
                </li>
                <li>
                  Drag <code>{fileName}</code> from Downloads into this folder and rename it to <code>game_data.sav</code>.
                </li>
                {mirror && (
                  <li>
                    Ryujinx keeps a second copy: do the same in <code>{mirror}</code> folder <strong>{slotId}</strong>.
                  </li>
                )}
              </>
            )}
          </ol>
          <Notice kind="plain">
            <span className="muted">After doing it by hand, open the save folder here again before making more changes, so the editor sees the new file.</span>
          </Notice>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={() => onDone(false)}>
              <Icon name="check" /> I replaced the file
            </button>
          </div>
        </div>
      )}

      {!platform && (
        <p className="faint small">
          Not sure where your save folder is? Close this and use "Find my save folder". Supported: {PLATFORMS.map((p) => p.name).join(', ')}.
        </p>
      )}
    </div>
  )
}
