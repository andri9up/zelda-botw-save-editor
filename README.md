<img src="assets/icon.svg" width="64" height="64" alt="">

# BotW Save Editor

A free save editor and 100% completion helper for **The Legend of Zelda: Breath of the Wild** (Nintendo Switch saves). It runs in your browser, and your save files never leave your computer.

**Open it:** https://andri9up.github.io/zelda-botw-save-editor/

## What it does

- **Finds the right save.** Open your save folder and every slot is listed newest first, with the real save time ("12 minutes ago"), autosave or manual, the place, the picture, play time, hearts and progress.
- **Knows where your saves are.** A first-visit guide shows the exact folder for nxnative, MacNativeGames, Ryujinx (macOS / Windows / Linux), the yuzu family, and real Switch dumps (JKSV / Checkpoint). Each path has a Copy button.
- **Edits** rupees, Mons, hearts, stamina, inventory slots, runes, the whole inventory (weapon durability and bonuses, armor upgrades and dye, materials, food and arrows), and horses.
- **Shows what each item does.** Items have their in-game picture, and stats such as attack, durability, defense per upgrade level, armor effects, hearts restored and cooking effects, plus the in-game description when you add items.
- **Tracks 100%:** all 900 Koroks, 120 shrines, 187 locations, 15 towers, Hinox / Talus / Molduga, side, shrine and main quests, memories, Divine Beasts and the Hyrule Compendium. It lists what is missing, by region and nearest to where you saved.
- **Interactive map, no save needed.** A zoomable map of Hyrule with every Korok, shrine, location, tower, boss, quest, memory and Divine Beast. Use it on a phone or tablet next to your Switch: tick things off as you find them (stored in your browser, with export / import), or load your save to see your real progress and where Link saved. Filters by category, status and region, a search, and links from the 100% tracker ("Show on map").
- **Stamps your in-game map.** Pick a category and a region and the editor places map stamps on the things you haven't found yet, then you go find them yourself. Your own stamps and pins are never touched. Once you've found the stamped places, one click removes those stamps and adds the next ones.
- **Mark as done** (optional cheat) for Koroks, shrines, locations, bosses and Compendium entries. It replays the same changes the game makes, such as adding the Korok Seed and the Spirit Orb.
- **Keeps you safe.** Backup first, undo for everything, and a check that stops you from overwriting a save the game wrote after you opened it.

## How saving works

Browsers aren't allowed to write into app-data folders (`~/Library`, `%APPDATA%`), so saving takes one extra step:

1. Close the game.
2. Click **Save changes**. You get a backup zip of your original save and the edited `game_data.sav`.
3. Paste the one-line command shown into Terminal or PowerShell. It copies the file into the right slot folder, but only if the game hasn't saved again since you opened it. You can also drag the file in by hand.

If you open a folder that Chrome does allow (a copied folder or an SD card), "Open with direct saving" writes straight into it.

## Supported saves

- Nintendo Switch saves for all versions: 1.0 up to 1.6, and 1.8 / 1.9, which is what the native Mac ports use. Editing is tested on 1.8 / 1.9; older versions open with a warning.
- Wii U / Cemu saves are not supported (different byte order).

## Development

```sh
npm install
npm run dev        # http://localhost:5173/zelda-botw-save-editor/
npm test           # unit + component tests
npm run build      # static site in dist/
```

- `src/lib/save/`: the save format (parser, inventory, map stamps, completion) as pure TypeScript with tests. Real saves for tests go in the git-ignored `fixtures-local/nxnative-save/` folder; tests that need them are skipped when it is absent.
- `src/data/`: game data (items, Koroks, shrines, locations, quests, bosses, compendium). See `docs/research/` for sources and how each "done" state is read.
- `docs/SPEC.md`: what the product does and why.
- Every push to `main` is deployed to GitHub Pages by `.github/workflows/deploy.yml`.

## Credits

Game facts come from community research: [leoetlino/botw](https://github.com/leoetlino/botw), [zeldaret/botw](https://github.com/zeldaret/botw), [zeldamods radar / objmap](https://github.com/zeldamods/radar), [MrCheeze/botw-tools](https://github.com/MrCheeze/botw-tools), [Marc Robledo's savegame editors](https://github.com/marcrobledo/savegame-editors) and the [ZeldaMods wiki](https://zeldamods.org/wiki/Save_Files).

Map pictures (`public/map/`) are the game's map, from the tile set that [objmap.zeldamods.org](https://objmap.zeldamods.org) serves (only the images are used, no objmap code). Rebuild them with `node scripts/build-map-tiles.mjs`; `docs/research/map-tiles.md` explains the zoom range, the size budget and how map positions are computed and checked. The map itself uses [Leaflet](https://leafletjs.com) and [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (BSD-2-Clause / MIT).

Item icons via [Marc Robledo's savegame-editors](https://github.com/marcrobledo/savegame-editors) (sprite sheets in `zelda-botw/assets`); the artwork is Nintendo's. Item stats and descriptions come from leoetlino/botw. Both are rebuilt with `node scripts/build-icons.mjs` and `node scripts/build-item-stats.mjs` (outputs are committed; the build does not run them).

## Legal

This is an unofficial fan-made tool. It is not affiliated with, endorsed by or sponsored by Nintendo. The Legend of Zelda and Breath of the Wild are trademarks of Nintendo. The source code is MIT licensed and provided as-is; game data, item artwork and map pictures belong to Nintendo and are not covered by that license (see `LICENSE`). Always keep backups.
