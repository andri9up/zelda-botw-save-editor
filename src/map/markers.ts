import type { CategoryId, Target } from '../lib/save/completion'
import { iconPath, type IconName } from '../ui/Icon'

/** One glyph per map category (own icon set; the stamp icons double as Korok / shrine / boss). */
export const MAP_GLYPH: Record<CategoryId, IconName> = {
  koroks: 'leaf',
  shrines: 'star',
  locations: 'pin',
  towers: 'tower',
  bosses: 'skull',
  sideQuests: 'scroll',
  shrineQuests: 'flag',
  mainQuests: 'crown',
  memories: 'camera',
  beasts: 'beast',
  compendium: 'list',
}

export type MarkerState = 'missing' | 'found' | 'done' | 'untracked'

export function markerState(t: Target): MarkerState {
  if (t.untracked) return 'untracked'
  if (t.done) return 'done'
  if (t.discovered) return 'found'
  return 'missing'
}

export const STATE_LABEL: Record<MarkerState, string> = {
  missing: 'Missing',
  found: 'Found, not finished',
  done: 'Done',
  untracked: 'Not tracked',
}

export function glyphSvg(name: IconName, size: number, stroke = 2): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPath(name)}"/></svg>`
}

const CHECK = `<svg class="mk-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPath('check')}"/></svg>`

/**
 * Marker HTML. Missing = solid disc with a ring; done = smaller, hollow, faded, with a check badge;
 * found (shrines entered but not finished) = solid disc with a dashed ring; untracked = dotted, faded.
 * Shape and opacity differ, not only colour.
 */
export function markerHtml(t: Target): string {
  const state = markerState(t)
  return `<span class="mk mk-${state}">${glyphSvg(MAP_GLYPH[t.category], state === 'done' ? 13 : 16)}${state === 'done' ? CHECK : ''}</span>`
}

/** Hit box of a marker (the visible disc is smaller; the box keeps taps easy on touch screens). */
export const MARKER_BOX = 40

export function clusterHtml(count: number, categories: CategoryId[]): string {
  const one = categories.length === 1 ? categories[0] : null
  const glyph = one ? glyphSvg(MAP_GLYPH[one], 13) : ''
  return `<span class="mk-cluster">${glyph}<b>${count}</b></span>`
}

export const LINK_HTML = `<span class="mk-link"><span class="mk-link-dot"></span><span class="mk-link-label">Link</span></span>`
