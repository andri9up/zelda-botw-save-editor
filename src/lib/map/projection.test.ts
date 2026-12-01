import { MAP_PX_H, MAP_PX_W, TRANSFORMATION, inWorld, latLngToWorld, pixelToWorld, tileGrid, tileOf, worldToLatLng, worldToPixel } from './projection'

describe('map projection', () => {
  it('maps the world corners to the picture corners', () => {
    expect(worldToPixel({ x: -6000, z: -5000 }, 0)).toEqual([0, 0])
    expect(worldToPixel({ x: 6000, z: 5000 }, 0)).toEqual([MAP_PX_W, MAP_PX_H])
    expect(worldToPixel({ x: 6000, z: 5000 }, 6)).toEqual([12000, 10000])
  })

  it('is 1 px per metre at zoom 6 and doubles per zoom', () => {
    const a = worldToPixel({ x: 0, z: 0 }, 6)
    const b = worldToPixel({ x: 10, z: 10 }, 6)
    expect(b[0] - a[0]).toBeCloseTo(10)
    expect(b[1] - a[1]).toBeCloseTo(10)
    const c = worldToPixel({ x: 10, z: 10 }, 7)
    expect(c[0]).toBeCloseTo(b[0] * 2)
  })

  it('round-trips world <-> pixel at every zoom', () => {
    for (const z of [0, 3, 6, 8]) {
      for (const p of [
        { x: -560.04, z: 1694.86 },
        { x: 3592.74, z: 2121.85 },
        { x: -5999, z: 4999 },
      ]) {
        const [px, py] = worldToPixel(p, z)
        const back = pixelToWorld(px, py, z)
        expect(back.x).toBeCloseTo(p.x, 6)
        expect(back.z).toBeCloseTo(p.z, 6)
      }
    }
  })

  it('puts known places in the right tiles (z6)', () => {
    // Great Plateau Tower (-560, 1695): pixel (5440, 6695) -> tile (21, 26).
    expect(tileOf({ x: -560.04, z: 1694.86 }, 6)).toEqual([21, 26])
    // Hateno Village (3593, 2122): pixel (9593, 7122) -> tile (37, 27).
    expect(tileOf({ x: 3592.74, z: 2121.85 }, 6)).toEqual([37, 27])
    // North is up: Hyrule Castle (Z -611) is above Kakariko (Z 985).
    expect(tileOf({ x: -254, z: -611.37 }, 6)[1]).toBeLessThan(tileOf({ x: 1806, z: 984.76 }, 6)[1])
  })

  it('knows the tile grid of the bundled zoom levels', () => {
    expect(tileGrid(0)).toEqual({ cols: 1, rows: 1 })
    expect(tileGrid(3)).toEqual({ cols: 6, rows: 5 })
    expect(tileGrid(6)).toEqual({ cols: 47, rows: 40 })
  })

  it('matches the Leaflet transformation: lat = z, lng = x', () => {
    const [a, b, c, d] = TRANSFORMATION
    const p = { x: 1806, z: 984.76 }
    const [lat, lng] = worldToLatLng(p)
    const zoom = 5
    const scale = 2 ** zoom
    const [px, py] = worldToPixel(p, zoom)
    expect(scale * (a * lng + b)).toBeCloseTo(px)
    expect(scale * (c * lat + d)).toBeCloseTo(py)
    expect(latLngToWorld(lat, lng)).toEqual(p)
  })

  it('tells world points apart from local (shrine interior) ones', () => {
    expect(inWorld({ x: 0, z: 0 })).toBe(true)
    expect(inWorld({ x: 7000, z: 0 })).toBe(false)
  })
})
