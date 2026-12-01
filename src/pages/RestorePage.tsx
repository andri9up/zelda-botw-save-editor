import { useRef, useState } from 'react'
import { readBackupZip, backupFromFiles, downloadBytes, putBackCommand, stamp, type BackupContents, type ShellKind } from '../lib/fs/export'
import { readCaption, formatDateTime, formatRelative } from '../lib/save/slot'
import { GameData } from '../lib/save/gamedata'
import { detectOs, platformById } from '../lib/platforms'
import type { Prefs } from '../state/prefs'
import { CopyButton, Notice } from '../ui/controls'
import { Icon } from '../ui/Icon'

interface RestoreSlot {
  id: string
  files: Record<string, Uint8Array>
  savedAt: number | null
  location: string
  ok: boolean
}

const SHELL: Record<string, ShellKind> = { macOS: 'mac', Windows: 'windows', Linux: 'linux' }

export function RestorePage({ prefs }: { prefs: Prefs }) {
  const input = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [slots, setSlots] = useState<RestoreSlot[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloaded, setDownloaded] = useState<Record<string, string[]>>({})
  const platform = platformById(prefs.platform)
  const variant = platform?.variants.find((v) => v.os === prefs.os) ?? platform?.variants[0]
  const isSwitch = platform?.id === 'switch'
  const shell = isSwitch ? null : (variant?.shell ?? SHELL[detectOs()])
  const knownRoot = Object.entries(prefs.customRoot).find(([k, v]) => k.startsWith(`${prefs.platform ?? 'none'}|`) && v)?.[1]
  const [root, setRoot] = useState(knownRoot ?? (variant && platform?.id !== 'macnativegames' && platform?.id !== 'ryujinx' && platform?.exactPath ? variant.pickPath : ''))

  const open = async (files: File[]) => {
    setError(null)
    try {
      let contents: BackupContents
      if (files.length === 1 && /\.zip$/i.test(files[0].name)) contents = readBackupZip(new Uint8Array(await files[0].arrayBuffer()))
      else {
        const all: Record<string, Uint8Array> = {}
        for (const f of files) {
          const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || `save/${f.name}`
          all[path] = new Uint8Array(await f.arrayBuffer())
        }
        contents = backupFromFiles(all)
      }
      if (!contents.slots.length) throw new Error('No Breath of the Wild save found in this backup.')
      setSlots(
        contents.slots.map((s) => {
          let ok = true
          try {
            GameData.parse(s.files['game_data.sav'])
          } catch {
            ok = false
          }
          let savedAt: number | null = null
          let location = ''
          try {
            if (s.files['caption.sav']) {
              const c = readCaption(s.files['caption.sav'])
              savedAt = c.savedAt
              location = c.location
            }
          } catch {
            /* optional */
          }
          return { id: s.id, files: s.files, savedAt, location, ok }
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this zip.')
      setSlots(null)
    }
  }

  /** One file per click, so browsers never block a second automatic download. */
  const getFile = (s: RestoreSlot, name: string) => {
    const out = `BotW-restore-slot${s.id}-${stamp()}-${name}`
    downloadBytes(s.files[name], out)
    setDownloaded((d) => ({ ...d, [s.id]: [...(d[s.id] ?? []).filter((n) => !n.endsWith(`-${name}`)), out] }))
  }

  return (
    <div className="page page-narrow stack-l">
      <section className="stack">
        <h1>Restore a backup</h1>
        <p className="muted" style={{ fontSize: 16 }}>
          Every time you save, the editor first downloads a backup zip of your original save (named like <code>BotW-backup-slot1-….zip</code>). Open it here to put
          your original save back.
        </p>
      </section>

      <div
        className="card"
        style={{ borderStyle: 'dashed', textAlign: 'center' }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const fs = Array.from(e.dataTransfer.files)
          if (fs.length) open(fs)
        }}
      >
        <div className="stack" style={{ alignItems: 'center' }}>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary btn-big" onClick={() => input.current?.click()}>
              <Icon name="restore" /> Open backup zip
            </button>
            <button type="button" className="btn btn-big" onClick={() => folderInput.current?.click()}>
              <Icon name="folder" /> Open unzipped backup folder
            </button>
          </div>
          <p className="muted small">Safari unzips downloads by itself: then open the "BotW-backup-…" folder instead. You can also drop the zip here.</p>
        </div>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) open([f])
            e.target.value = ''
          }}
        />
        <input
          ref={folderInput}
          type="file"
          hidden
          multiple
          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
          onChange={(e) => {
            const fs = Array.from(e.target.files ?? [])
            if (fs.length) open(fs)
            e.target.value = ''
          }}
        />
      </div>

      {error && <Notice kind="danger">{error}</Notice>}

      {slots && (
        <section className="stack">
          <Notice kind="warn">Close the game before restoring.</Notice>
          {platform?.id === 'ryujinx' && (
            <Notice kind="plain">
              <span className="muted">Ryujinx keeps two copies of each save (folders "0" and "1" next to each other). Put the restored file in both.</span>
            </Notice>
          )}
          {shell && (
            <div className="field">
              <label className="field-label" htmlFor="restore-root">
                Your save folder (the one with the numbered slot folders)
              </label>
              <input id="restore-root" className="input mono" value={root} placeholder="Paste the full path of your save folder" onChange={(e) => setRoot(e.target.value)} />
            </div>
          )}
          {slots.map((s) => {
            const names = downloaded[s.id]
            const cmd =
              names && shell && root.trim()
                ? putBackCommand({
                    shell,
                    saveRoot: root.trim(),
                    slotId: s.id === 'save' ? '' : s.id,
                    files: names.map((n) => ({ downloaded: n, target: n.split('-').pop()! })),
                  })
                : null
            return (
              <div key={s.id} className="card stack">
                <div className="row-between">
                  <div>
                    <h3>Slot {s.id}</h3>
                    <span className="muted small">
                      {s.savedAt ? `${formatDateTime(s.savedAt)} (${formatRelative(s.savedAt)})` : 'Save time unknown'}
                      {s.location ? ` · ${s.location}` : ''}
                    </span>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-primary" disabled={!s.ok} onClick={() => getFile(s, 'game_data.sav')}>
                      <Icon name="download" /> Get the save (game_data.sav)
                    </button>
                    {(s.files['caption.sav'] || s.files['caption.jpg']) && (
                      <button
                        type="button"
                        className="btn"
                        disabled={!s.ok}
                        title="The picture and info shown in the game's save list"
                        onClick={() => {
                          if (s.files['caption.sav']) getFile(s, 'caption.sav')
                          if (s.files['caption.jpg']) window.setTimeout(() => getFile(s, 'caption.jpg'), 300)
                        }}
                      >
                        Also get the save-list picture
                      </button>
                    )}
                  </div>
                </div>
                {!s.ok && <Notice kind="danger">The save inside this backup is damaged and can't be restored.</Notice>}
                {names && (
                  <div className="stack-s">
                    <span className="muted small">Downloaded: {names.join(', ')}</span>
                    {cmd ? (
                      <>
                        <span className="small">Paste this into {shell === 'windows' ? 'PowerShell' : 'Terminal'} to put them back:</span>
                        <div className="code-block">{cmd}</div>
                        <CopyButton text={cmd} label="Copy command" />
                      </>
                    ) : (
                      <span className="small">
                        Copy each file into slot folder <strong>{s.id}</strong> of your {isSwitch ? 'JKSV / Checkpoint backup on the SD card' : 'save'}, removing the{' '}
                        <code>BotW-restore-…-</code> start of the name so it is called <code>game_data.sav</code> (and <code>caption.sav</code> /{' '}
                        <code>caption.jpg</code>).{isSwitch ? ' Then use Restore in JKSV / Checkpoint.' : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}
    </div>
  )
}
