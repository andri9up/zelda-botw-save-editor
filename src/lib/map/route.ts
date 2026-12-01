/** `#/map?focus=<target id>` deep links. */

export interface MapRoute {
  focus: string | null
}

/** Parses a location hash. Returns null when it is not the map route. */
export function parseMapHash(hash: string): MapRoute | null {
  const h = hash.replace(/^#\/?/, '')
  const m = /^map(?:[/?]|$)/.exec(h)
  if (!m) return null
  const q = h.indexOf('?')
  const params = new URLSearchParams(q === -1 ? '' : h.slice(q + 1))
  const focus = params.get('focus')?.trim()
  return { focus: focus || null }
}

export function mapHash(opts: { focus?: string | null } = {}): string {
  return opts.focus ? `#/map?focus=${encodeURIComponent(opts.focus)}` : '#/map'
}
