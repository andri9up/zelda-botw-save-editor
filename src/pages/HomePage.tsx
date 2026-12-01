import { SaveOpener } from './SaveOpener'
import { PlatformHowTo } from './GuideModal'
import { platformById } from '../lib/platforms'
import type { Prefs } from '../state/prefs'

export function HomePage({ prefs, setPrefs, onOpenGuide, onLoaded }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; onOpenGuide: () => void; onLoaded: () => void }) {
  const platform = platformById(prefs.platform)
  return (
    <div className="page stack-l">
      <section className="stack" style={{ maxWidth: 760 }}>
        <h1>Edit your Breath of the Wild save and finish 100%.</h1>
        <p className="muted" style={{ fontSize: 17 }}>
          Open your save folder, pick the save you want (the newest one is marked), then change rupees, hearts, inventory and horses,
          or track every missing Korok, shrine and location. You can even stamp the missing ones on your in-game map.
        </p>
      </section>

      <SaveOpener onLoaded={onLoaded} />

      <section className="grid-2">
        <div className="card stack">
          <div className="row-between">
            <h3>{platform ? `Your save folder (${platform.name})` : 'Where is my save folder?'}</h3>
            <button type="button" className="btn btn-s" onClick={onOpenGuide}>
              {platform ? 'Change' : 'Show me'}
            </button>
          </div>
          {platform ? (
            <PlatformHowTo platform={platform} os={prefs.os} onOs={(os) => setPrefs({ os })} />
          ) : (
            <p className="muted">Tell us how you play (Mac port, Ryujinx, yuzu, or a real Switch) and we'll show the exact folder.</p>
          )}
        </div>
        <div className="card stack">
          <h3>How saving works</h3>
          <ol className="stack-s muted" style={{ margin: 0, paddingLeft: 20 }}>
            <li>Close the game first.</li>
            <li>Edit in this page. Every change can be undone.</li>
            <li>
              Click <strong>Save changes</strong>: you get a backup of your original save and the edited file.
            </li>
            <li>Paste the one-line copy command we give you into Terminal, or drag the file into the slot folder.</li>
          </ol>
          <p className="faint small">Browsers are not allowed to write into app-data folders, so the last step is done by you. It takes about ten seconds.</p>
        </div>
      </section>
    </div>
  )
}
