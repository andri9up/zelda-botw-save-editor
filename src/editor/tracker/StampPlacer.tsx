import { useMemo, useState } from 'react'
import { REGIONS, getTargets, type CategoryId } from '../../lib/save/completion'
import type { StampIcon } from '../../lib/save/stamps'
import { Icon } from '../../ui/Icon'
import { Notice } from '../../ui/controls'
import type { TabProps } from '../types'
import { ICON_NAME_LABEL, applyStampPlan, isMissing, missingByRegion, noun, planStamps, plural } from './plan'

export function StampGlyph({ icon, size = 16 }: { icon: StampIcon; size?: number }) {
  return <Icon name={icon} size={size} />
}

/**
 * Region picker + preview + "Place stamps" for one category. Used by the Map stamps tab and by the
 * tracker's "Stamp these on my map" shortcut.
 */
export function StampPlacer({
  gd,
  edit,
  toast,
  category,
  initialRegion = null,
  onPlaced,
}: Pick<TabProps, 'gd' | 'edit' | 'toast'> & { category: CategoryId; initialRegion?: string | null; onPlaced?: (n: number) => void }) {
  const [region, setRegion] = useState<string | null>(initialRegion)
  const counts = useMemo(() => missingByRegion(gd, category), [gd, category])
  const plan = useMemo(() => planStamps(gd, category, region), [gd, category, region])
  const totalMissing = useMemo(() => getTargets(gd, category).filter(isMissing).length, [gd, category])
  const regions = REGIONS.filter((r) => counts.has(r) || r === region)

  const place = () => {
    const where = region ? `in ${region}` : 'across Hyrule'
    let placed = 0
    let ran = false
    const ok = edit(`Stamped ${plan.willPlace} missing ${noun(category, plan.willPlace)} ${where}`, (g) => {
      placed = applyStampPlan(g, category, region)
      ran = true
    })
    if (ok && placed) {
      toast(`Placed ${plural(placed, 'stamp')}. Save your changes, then open the map in game.`)
      onPlaced?.(placed)
    } else if (ran && !placed) toast('No stamps were placed. Everything here already has a stamp, or no stamps are free.', 'error')
  }

  const order = plan.fromLink ? 'nearest to where you saved' : region ? `nearest to the middle of ${region}` : 'in list order'
  const needs = plan.candidates.length

  return (
    <div className="stack">
      <div className="stack-s">
        <span className="field-label" id={`stamp-region-${category}`}>
          Region
        </span>
        <div className="chips" role="group" aria-labelledby={`stamp-region-${category}`}>
          <button type="button" className="chip" aria-pressed={region === null} onClick={() => setRegion(null)}>
            All regions · {totalMissing} missing
          </button>
          {regions.map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={region === r} onClick={() => setRegion(r)}>
              {r} · {counts.get(r) ?? 0} missing
            </button>
          ))}
        </div>
      </div>

      <div className="panel stack-s" aria-live="polite">
        {plan.missing === 0 ? (
          <p>
            No missing {noun(category, 2)} {region ? `in ${region}` : 'left'}. Pick another region or category.
          </p>
        ) : plan.free === 0 ? (
          <p>
            No free stamps. The game shows up to 100 stamps; remove some (in game, or with the cleanup on the Map stamps tab) and try again.
          </p>
        ) : needs === 0 ? (
          <p>All {plural(plan.missing - plan.noPosition, 'missing place')} here already have a stamp on your map.</p>
        ) : (
          <p className="row" style={{ gap: 'var(--s2)' }}>
            <StampGlyph icon={plan.icon} />
            <span>
              Will place <strong className="num">{plural(plan.willPlace, 'stamp')}</strong> ({ICON_NAME_LABEL[plan.icon]} icon) {order}.
            </span>
          </p>
        )}
        {plan.missing > 0 && (
          <ul className="muted small stack-s" style={{ margin: 0, paddingLeft: 'var(--s4)' }}>
            <li>
              {plan.missing} missing {noun(category, plan.missing)} {region ? `in ${region}` : 'in total'}.
            </li>
            {plan.free > 0 && needs > plan.willPlace && (
              <li>
                {needs} need a stamp but only {plural(plan.free, 'stamp is', 'stamps are')} free, so the nearest {plan.willPlace} get one.
              </li>
            )}
            {plan.alreadyStamped > 0 && <li>{plural(plan.alreadyStamped, 'already has a stamp', 'already have a stamp')} and stay as they are.</li>}
            {plan.noPosition > 0 && <li>{plan.noPosition} have no known map position and are skipped.</li>}
          </ul>
        )}
      </div>

      {plan.dlcSkipped > 0 && <span className="faint small">{plan.dlcSkipped} unfinished DLC entries here are not stamped.</span>}

      <div className="row">
        <button type="button" className="btn btn-primary" disabled={plan.willPlace === 0} onClick={place}>
          <Icon name="map" /> {plan.willPlace ? `Place ${plural(plan.willPlace, 'stamp')}` : 'Place stamps'}
        </button>
      </div>
    </div>
  )
}

export function NoStampsNotice() {
  return (
    <Notice kind="warn">
      This save has no map stamp data the editor can read (the <span className="mono">MapApp_MapIconNo</span> and{' '}
      <span className="mono">MapApp_MapIconPos</span> entries are missing or don’t match), so stamps can’t be shown or placed. Everything else in the editor
      still works.
    </Notice>
  )
}
