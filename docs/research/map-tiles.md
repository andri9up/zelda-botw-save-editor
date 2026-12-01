# Map tiles and the world ↔ map transform

Research date: 2026-12-01. Used by the Map page (`src/pages/MapPage.tsx`, `src/map/`, `src/lib/map/`).

## Source

The tiles are the ones the objmap frontend loads: `https://objmap.zeldamods.org/game_files/maptex/{z}/{x}/{y}.png`. The base URL comes from objmap's `.env` (`VUE_APP_GAME_FILES`), and the path comes from its tile layer. Only the images are downloaded. No objmap code is used, because objmap is GPL-3.0. The picture is the game's own map, © Nintendo, and is credited on the About page, in the README and in `LICENSE`.

`scripts/build-map-tiles.mjs` does the download:
- 4 requests at a time, 4 tries with backoff, and a 404 is recorded as "no tile" and never retried.
- Source files are cached in `node_modules/.cache/botw-maptex`, so re-encoding at another quality makes no network requests. Existing outputs are skipped unless `--force` is given.
- Tiles are converted to WebP with sharp and written to `public/map/{z}/{x}/{y}.webp`.
- The server sends some `.png` URLs as WebP; sharp detects the real format.

## Zoom range and size

| zoom | tiles | m per px | size (WebP q80) |
|---|---|---|---|
| 0–4 | 164 | 64 → 4 | 0.7 MB |
| 5 | 480 | 2 | 2.2 MB |
| 6 | 1,880 | 1 | 8.1 MB |
| **total** | **2,524** | | **11.0 MB** (17 MB on disk with 4 KB blocks) |

The budget was 25 MB. Quality 70 came to 8.2 MB, and quality 80 was chosen because the contour lines read better. z6 is 1 px per metre, enough to read the terrain around a Korok: rocks, ponds, ruins, roads. z7 (0.5 m/px) would add about 7,400 tiles, roughly 26 MB more, so the map zooms to 7 and 8 by upscaling z6 (Leaflet `maxNativeZoom: 6`). No tile was missing from the grid; the script reported 0 × 404.

## Transform

World: X runs west to east from −6000 to 6000 m, and Z runs north to south from −5000 to 5000 m. Y is height and is not used. The map picture covers exactly that 12,000 × 10,000 m rectangle. At zoom 0 one pixel is 64 m, and each zoom halves that:

```
px = (x + 6000) / 64 · 2^zoom
py = (z + 5000) / 64 · 2^zoom
```

So zoom 6 is 12,000 × 10,000 px, cut into 47 × 40 tiles of 256 px. North (−Z) is at the top and the Y axis is not flipped. In Leaflet the map uses `CRS.Simple` with `Transformation(1/64, 6000/64, 1/64, 5000/64)`, and a world point is `LatLng(lat = z, lng = x)`.

The code is in `src/lib/map/projection.ts`, with unit tests in `projection.test.ts`. These cover the corners, the scale, round trips, and the tiles of known places.

## Verification

`node scripts/verify-map-projection.mjs [outDir]` stitches z6 tiles around nine known points and draws a crosshair at the computed pixel. In every crop the crosshair sat on the matching feature:

| Place | World X, Z | What is under the crosshair |
|---|---|---|
| Great Plateau Tower | −560, 1695 | Open ground in the ruins field east of the Temple of Time; the temple is about 300 m south-west |
| Oman Au Shrine | −672, 1514 | Beside the ponds north-west of the tower, south of the plateau road |
| Ja Baij Shrine | −448, 1990 | Inside the Eastern Abbey ruins grid |
| Kakariko Village | 1806, 985 | The village houses at the pond, with the road through the valley |
| Ta'loh Naeg Shrine | 1841, 891 | North end of the village, above the houses |
| Hateno Village | 3593, 2122 | On the village road among the houses |
| Hateno Tower | 2736, 2134 | A small rise beside the river and the bridge |
| Hyrule Castle | −254, −611 | The castle gate between the two bridges; Castle Town's street grid is to the south |
| Central Tower | −789, 442 | Open field inside the road loop |

All nine points line up, and they are up to 4 km apart in both axes. A scale error or an offset would show up as drift between them, and none does. Playwright screenshots of the live page show the same: deep links to `Location_Kakariko` and `MapTower_07` land on the village and the tower.
