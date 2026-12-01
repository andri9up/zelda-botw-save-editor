import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import 'leaflet.markercluster'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import type { CategoryId, Target } from '../lib/save/completion'
import { MAX_NATIVE_ZOOM, TRANSFORMATION, WORLD, latLngToWorld, worldToLatLng, type WorldXZ } from '../lib/map/projection'
import { LINK_HTML, MARKER_BOX, clusterHtml, markerHtml, markerState } from './markers'

export interface MapView {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  center: WorldXZ
  zoom: number
}

export interface MapControl {
  flyTo: (p: WorldXZ, zoom?: number) => void
  fitPoints: (ps: WorldXZ[]) => void
  fitAll: () => void
  retryTiles: () => void
}

type Positioned = Target & { x: number; z: number }

// Cluster bubbles are not keyboard stops (they would be unnamed buttons); the panel list is the
// keyboard and screen reader route to every item.
L.MarkerCluster.prototype.options = L.Util.extend(Object.create(L.Marker.prototype.options), { keyboard: false })

const CRS = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(...TRANSFORMATION) }) as L.CRS
const WORLD_BOUNDS = L.latLngBounds(worldToLatLng({ x: WORLD.minX, z: WORLD.minZ }), worldToLatLng({ x: WORLD.maxX, z: WORLD.maxZ }))
const MAX_ZOOM = 8
/** Zoom used when jumping to one item: 1 px per metre, enough to read the terrain around it. */
export const FOCUS_ZOOM = 6

interface MarkerOpts extends L.MarkerOptions {
  targetId: string
  category: CategoryId
}

function makeIcon(t: Target, selected = false) {
  return L.divIcon({
    html: markerHtml(t),
    className: selected ? 'mk-box mk-selected' : 'mk-box',
    iconSize: [MARKER_BOX, MARKER_BOX],
    iconAnchor: [MARKER_BOX / 2, MARKER_BOX / 2],
  })
}

/** Space the popup keeps free: the map buttons at the top, the bottom sheet on phones. */
function popupPadding(): Pick<L.PopupOptions, 'autoPanPaddingTopLeft' | 'autoPanPaddingBottomRight'> {
  const phone = window.matchMedia('(max-width: 760px)').matches
  return { autoPanPaddingTopLeft: [16, 64], autoPanPaddingBottomRight: [16, phone ? 110 : 16] }
}

const stateKey = (t: Target) => markerState(t)

export type TileStatus = { loading: boolean; failed: number; loaded: number }

export function LeafletMap({
  items,
  link,
  selected,
  onSelect,
  onView,
  renderPopup,
  controlRef,
  onTiles,
  label,
}: {
  items: Target[]
  link: WorldXZ | null
  selected: Target | null
  onSelect: (id: string | null) => void
  onView: (v: MapView) => void
  renderPopup: (t: Target) => ReactNode
  controlRef: RefObject<MapControl | null>
  onTiles: (s: TileStatus) => void
  label: string
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const groupRef = useRef<L.MarkerClusterGroup | null>(null)
  const markers = useRef(new Map<string, { marker: L.Marker; key: string }>())
  const linkMarker = useRef<L.Marker | null>(null)
  const selMarker = useRef<L.Marker | null>(null)
  const popupRef = useRef<L.Popup | null>(null)
  const [popupEl] = useState(() => document.createElement('div'))
  const cb = useRef({ onSelect, onView, onTiles })
  cb.current = { onSelect, onView, onTiles }
  const selectedId = useRef<string | null>(null)

  // Create the map once.
  useEffect(() => {
    const map = L.map(el.current!, {
      crs: CRS,
      minZoom: 1,
      maxZoom: MAX_ZOOM,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 90,
      maxBounds: WORLD_BOUNDS.pad(0.15),
      maxBoundsViscosity: 0.8,
      attributionControl: false,
      keyboard: true,
    })
    mapRef.current = map
    map.fitBounds(WORLD_BOUNDS)

    const status: TileStatus = { loading: true, failed: 0, loaded: 0 }
    const tiles = L.tileLayer(`${import.meta.env.BASE_URL}map/{z}/{x}/{y}.webp`, {
      bounds: WORLD_BOUNDS,
      minZoom: 0,
      maxZoom: MAX_ZOOM,
      maxNativeZoom: MAX_NATIVE_ZOOM,
      minNativeZoom: 0,
      noWrap: true,
      keepBuffer: 3,
    })
    tiles.on('loading', () => cb.current.onTiles({ ...status, loading: true }))
    tiles.on('tileload', () => void status.loaded++)
    tiles.on('tileerror', () => {
      status.failed++
      cb.current.onTiles({ ...status })
    })
    tiles.on('load', () => {
      status.loading = false
      cb.current.onTiles({ ...status })
    })
    tiles.addTo(map)

    const group = L.markerClusterGroup({
      // Merge less as you zoom in; at the deepest zooms only items on the same spot stay merged
      // (a tower that is also a location), and clicking those fans them out.
      maxClusterRadius: (z: number) => (z >= 6 ? 14 : z >= 4 ? 36 : 52),
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      chunkedLoading: true,
      removeOutsideVisibleBounds: true,
      iconCreateFunction: (cluster) => {
        const children = cluster.getAllChildMarkers()
        const cats = [...new Set(children.map((m) => (m.options as MarkerOpts).category))]
        const n = cluster.getChildCount()
        const size = n >= 100 ? 46 : 40
        return L.divIcon({ html: clusterHtml(n, cats), className: 'mk-box', iconSize: [size, size] })
      },
    })
    group.on('click', (e) => {
      const id = ((e as L.LeafletMouseEvent & { layer: L.Marker }).layer.options as MarkerOpts).targetId
      cb.current.onSelect(id)
    })
    group.addTo(map)
    groupRef.current = group

    const popup = L.popup({ maxWidth: 320, minWidth: 240, offset: [0, -12], className: 'map-popup', closeButton: true, ...popupPadding() })
    popup.setContent(popupEl)
    popup.on('remove', () => {
      if (selectedId.current) cb.current.onSelect(null)
    })
    popupRef.current = popup

    const report = () => {
      const b = map.getBounds()
      const sw = latLngToWorld(b.getSouth(), b.getWest())
      const ne = latLngToWorld(b.getNorth(), b.getEast())
      const c = map.getCenter()
      cb.current.onView({
        minX: Math.min(sw.x, ne.x),
        maxX: Math.max(sw.x, ne.x),
        minZ: Math.min(sw.z, ne.z),
        maxZ: Math.max(sw.z, ne.z),
        center: latLngToWorld(c.lat, c.lng),
        zoom: map.getZoom(),
      })
    }
    map.on('moveend', report)
    report()

    // The panel can change the map's size (drawer, window resize).
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    ro.observe(el.current!)

    controlRef.current = {
      flyTo: (p, zoom = FOCUS_ZOOM) => map.flyTo(worldToLatLng(p), Math.max(map.getZoom(), zoom), { duration: 0.6 }),
      fitPoints: (ps) => {
        if (!ps.length) return
        const b = L.latLngBounds(ps.map(worldToLatLng))
        map.flyToBounds(b.pad(0.1), { maxZoom: FOCUS_ZOOM, duration: 0.6 })
      },
      fitAll: () => map.flyToBounds(WORLD_BOUNDS, { duration: 0.6 }),
      retryTiles: () => {
        status.failed = 0
        tiles.redraw()
      },
    }
    const markerMap = markers.current

    return () => {
      ro.disconnect()
      controlRef.current = null
      markerMap.clear()
      linkMarker.current = null
      selMarker.current = null
      map.remove()
      mapRef.current = null
    }
  }, [controlRef, popupEl])

  // Keep markers in sync with the visible items (diff, so a tick only touches one marker).
  useEffect(() => {
    const group = groupRef.current
    if (!group) return
    const want = new Map<string, Positioned>()
    // The selected item is drawn on its own above the clusters (see below), so it is never hidden in one.
    for (const t of items) if (t.x !== undefined && t.z !== undefined && t.id !== selected?.id) want.set(t.id, t as Positioned)
    const remove: L.Marker[] = []
    for (const [id, m] of markers.current) {
      if (!want.has(id)) {
        remove.push(m.marker)
        markers.current.delete(id)
      }
    }
    if (remove.length) group.removeLayers(remove)
    const add: L.Marker[] = []
    for (const t of want.values()) {
      const key = stateKey(t)
      const have = markers.current.get(t.id)
      if (have) {
        if (have.key !== key) {
          have.marker.setIcon(makeIcon(t))
          have.key = key
        }
        continue
      }
      const opts: MarkerOpts = { icon: makeIcon(t), keyboard: false, title: t.name, targetId: t.id, category: t.category, riseOnHover: true }
      const marker = L.marker(worldToLatLng(t), opts)
      markers.current.set(t.id, { marker, key })
      add.push(marker)
    }
    if (add.length) group.addLayers(add)
  }, [items, selected?.id])

  // Link's saved position.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!link) {
      linkMarker.current?.remove()
      linkMarker.current = null
      return
    }
    const icon = L.divIcon({ html: LINK_HTML, className: 'mk-box', iconSize: [40, 40], iconAnchor: [20, 20] })
    if (!linkMarker.current) {
      linkMarker.current = L.marker(worldToLatLng(link), { icon, keyboard: false, zIndexOffset: 1000, interactive: false }).addTo(map)
    } else linkMarker.current.setLatLng(worldToLatLng(link))
  }, [link])

  // Popup follows the selection.
  useEffect(() => {
    const map = mapRef.current
    const popup = popupRef.current
    selectedId.current = selected?.id ?? null
    if (!map || !popup) return
    if (!selected || selected.x === undefined || selected.z === undefined) {
      selMarker.current?.remove()
      selMarker.current = null
      if (map.hasLayer(popup)) map.closePopup(popup)
      return
    }
    const ll = worldToLatLng(selected as Positioned)
    if (!selMarker.current) {
      selMarker.current = L.marker(ll, { icon: makeIcon(selected, true), keyboard: false, zIndexOffset: 900 }).addTo(map)
      selMarker.current.on('click', () => {
        const p = popupRef.current
        if (p && !map.hasLayer(p)) p.openOn(map)
      })
    } else {
      selMarker.current.setLatLng(ll)
      selMarker.current.setIcon(makeIcon(selected, true))
    }
    popup.setLatLng(ll)
    if (!map.hasLayer(popup)) popup.openOn(map)
  }, [selected])

  // Content height changes (status, buttons) need Leaflet to re-measure the popup. Only when the
  // selected item changes: update() also auto-pans, and panning re-renders the page (view state).
  useLayoutEffect(() => {
    if (popupRef.current && mapRef.current?.hasLayer(popupRef.current)) popupRef.current.update()
  }, [selected])

  return (
    <>
      <div ref={el} className="map-canvas" role="region" aria-label={label} />
      {selected && createPortal(renderPopup(selected), popupEl)}
    </>
  )
}
