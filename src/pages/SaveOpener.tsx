import { useRef, useState, type DragEvent } from 'react'
import { useSession } from '../state/session'
import { filesFromDrop, filesFromInput, canPickWritableFolder, pickWritableFolder } from '../lib/fs/folder'
import { Icon } from '../ui/Icon'

/** Big drop zone + "Open save folder" button. Calls onLoaded with how many slots were found. */
export function SaveOpener({ onLoaded, compact }: { onLoaded: (n: number) => void; compact?: boolean }) {
  const { loadFiles, loading, toast } = useSession()
  const dirInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const finish = (n: number) => {
    if (!n) {
      toast(
        <>
          No Breath of the Wild save found there. Open the folder that contains the numbered slot folders (0, 1, 2…), or use
          "Find my save folder" for the exact path.
        </>,
        'error',
      )
      return
    }
    onLoaded(n)
  }

  const onDrop = async (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    finish(await loadFiles(await filesFromDrop(e.dataTransfer)))
  }

  return (
    <div
      className="card"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      style={{
        borderStyle: 'dashed',
        borderColor: over ? 'var(--accent)' : 'var(--line-strong)',
        background: over ? 'var(--accent-soft)' : undefined,
        padding: compact ? 'var(--s4)' : 'var(--s6)',
        textAlign: 'center',
      }}
    >
      <div className="stack" style={{ alignItems: 'center' }}>
        {!compact && <Icon name="folder" size={36} />}
        <div className="row" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary btn-big" disabled={loading} onClick={() => dirInput.current?.click()}>
            <Icon name="folder" /> {loading ? 'Reading saves…' : 'Open save folder'}
          </button>
          <button type="button" className="btn btn-big" disabled={loading} onClick={() => fileInput.current?.click()}>
            Open one game_data.sav
          </button>
        </div>
        <p className="muted small">…or drag the save folder onto this box. Nothing is uploaded; files are read by your browser only.</p>
        {canPickWritableFolder() && !compact && (
          <p className="faint small">
            Using a copied folder or an SD card in Chrome?{' '}
            <button
              type="button"
              className="btn btn-ghost btn-s"
              onClick={async () => {
                try {
                  finish(await loadFiles(await pickWritableFolder()))
                } catch (e) {
                  if ((e as Error).name === 'AbortError') return
                  toast('Chrome does not allow saving straight into this folder. Use "Open save folder" instead; you will get a one-step copy command after editing.', 'error')
                }
              }}
            >
              Open with direct saving
            </button>
          </p>
        )}
      </div>
      <input
        ref={dirInput}
        type="file"
        hidden
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={async (e) => {
          const files = e.target.files
          if (files?.length) finish(await loadFiles(filesFromInput(files)))
          e.target.value = ''
        }}
      />
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".sav"
        onChange={async (e) => {
          const files = e.target.files
          if (files?.length) finish(await loadFiles(filesFromInput(files)))
          e.target.value = ''
        }}
      />
    </div>
  )
}
