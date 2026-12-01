import { useState } from 'react'
import { Modal, CopyButton, Notice } from '../ui/controls'
import { PLATFORMS, detectOs, platformById, type Platform } from '../lib/platforms'
import type { Prefs } from '../state/prefs'

export function PlatformHowTo({ platform, os, onOs }: { platform: Platform; os: string | null; onOs?: (os: string) => void }) {
  const variant = platform.variants.find((v) => v.os === os) ?? platform.variants.find((v) => v.os === detectOs()) ?? platform.variants[0]
  return (
    <div className="stack">
      {platform.variants.length > 1 && (
        <div className="chips" role="group" aria-label="Your computer">
          {platform.variants.map((v) => (
            <button key={v.os} type="button" className="chip" aria-pressed={v.os === variant.os} onClick={() => onOs?.(v.os)}>
              {v.os}
            </button>
          ))}
        </div>
      )}
      <div className="stack-s">
        <span className="field-label">Save folder</span>
        <div className="path">
          <code>{variant.pickPath}</code>
          <CopyButton text={variant.pickPath} small />
        </div>
      </div>
      <ol className="stack-s" style={{ margin: 0, paddingLeft: 20 }}>
        {variant.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {platform.notes?.map((n) => (
        <Notice key={n} kind="plain">
          <span className="muted">{n}</span>
        </Notice>
      ))}
    </div>
  )
}

export function GuideModal({
  prefs,
  onClose,
  onChoose,
}: {
  prefs: Prefs
  onClose: () => void
  onChoose: (platform: string, os: string | null) => void
}) {
  const [picked, setPicked] = useState<string | null>(prefs.platform)
  const [os, setOs] = useState<string | null>(prefs.os)
  const platform = platformById(picked)

  return (
    <Modal title={platform ? `Find your save: ${platform.name}` : 'Where do you play Breath of the Wild?'} onClose={onClose} wide>
      {!platform ? (
        <div className="stack">
          <p className="muted">Pick how you play. We'll show you exactly where your save files are. You can change this any time with "Find my save folder" at the top.</p>
          <div className="grid-3">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="card card-tight"
                style={{ textAlign: 'left', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
                onClick={() => {
                  setPicked(p.id)
                  const v = p.variants.find((x) => x.os === detectOs()) ?? p.variants[0]
                  setOs(v.os)
                  onChoose(p.id, v.os)
                }}
              >
                <h3 style={{ marginBottom: 4 }}>{p.name}</h3>
                <span className="muted small">{p.tagline}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="stack">
          <PlatformHowTo
            platform={platform}
            os={os}
            onOs={(o) => {
              setOs(o)
              onChoose(platform.id, o)
            }}
          />
          <div className="row-between" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setPicked(null)}>
              I play somewhere else
            </button>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Got it
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
