/**
 * World position <-> map tile pixels for the bundled Hyrule map (public/map/{z}/{x}/{y}.webp).
 *
 * World: X runs west -> east (-6000..6000 m), Z runs north -> south (-5000..5000 m), Y is height
 * and does not matter for the map. The map picture covers exactly that 12,000 x 10,000 m area.
 *
 * At zoom 0 one pixel is 64 m, and every zoom level halves that:
 *
 *   px = (x + 6000) / 64 * 2^zoom        py = (z + 5000) / 64 * 2^zoom
 *
 * So zoom 6 is 1 px per metre (12,000 x 10,000 px, 47 x 40 tiles of 256 px). There is no Y flip:
 * north (negative Z) is at the top, like the in-game map. These are the numbers the tile set was
 * cut with (scripts/build-map-tiles.mjs uses the same constants); checked against the terrain by
 * overlaying towers, villages and shrines (see docs/research/map-tiles.md).
 *
 * In Leaflet (CRS.Simple with TRANSFORMATION below) a world point is LatLng(lat = z, lng = x).
 */

export const TILE_SIZE = 256
export const WORLD = { minX: -6000, maxX: 6000, minZ: -5000, maxZ: 5000 } as const
/** Metres per pixel at zoom 0. */
export const METRES_PER_PX_Z0 = 64
/** Map picture size in pixels at zoom 0 (187.5 x 156.25). */
export const MAP_PX_W = (WORLD.maxX - WORLD.minX) / METRES_PER_PX_Z0
export const MAP_PX_H = (WORLD.maxZ - WORLD.minZ) / METRES_PER_PX_Z0
/** Deepest zoom with tiles in public/map. Deeper zooms upscale these. */
export const MAX_NATIVE_ZOOM = 6

/** Leaflet `L.Transformation(a, b, c, d)`: pixel = (a * lng + b, c * lat + d) at zoom 0. */
export const TRANSFORMATION = [1 / METRES_PER_PX_Z0, -WORLD.minX / METRES_PER_PX_Z0, 1 / METRES_PER_PX_Z0, -WORLD.minZ / METRES_PER_PX_Z0] as const

export interface WorldXZ {
  x: number
  z: number
}

export function worldToPixel(p: WorldXZ, zoom: number): [number, number] {
  const s = 2 ** zoom / METRES_PER_PX_Z0
  return [(p.x - WORLD.minX) * s, (p.z - WORLD.minZ) * s]
}

export function pixelToWorld(px: number, py: number, zoom: number): WorldXZ {
  const s = METRES_PER_PX_Z0 / 2 ** zoom
  return { x: px * s + WORLD.minX, z: py * s + WORLD.minZ }
}

/** The tile (column, row) that holds a world point at `zoom`. */
export function tileOf(p: WorldXZ, zoom: number): [number, number] {
  const [px, py] = worldToPixel(p, zoom)
  return [Math.floor(px / TILE_SIZE), Math.floor(py / TILE_SIZE)]
}

/** Number of tile columns and rows at `zoom` (the last ones are partly empty). */
export function tileGrid(zoom: number): { cols: number; rows: number } {
  return { cols: Math.ceil((MAP_PX_W * 2 ** zoom) / TILE_SIZE), rows: Math.ceil((MAP_PX_H * 2 ** zoom) / TILE_SIZE) }
}

/** Leaflet LatLng tuple for a world point. */
export const worldToLatLng = (p: WorldXZ): [number, number] => [p.z, p.x]
export const latLngToWorld = (lat: number, lng: number): WorldXZ => ({ x: lng, z: lat })

export function inWorld(p: WorldXZ): boolean {
  return p.x >= WORLD.minX && p.x <= WORLD.maxX && p.z >= WORLD.minZ && p.z <= WORLD.maxZ
}
