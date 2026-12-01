# BotW Save Editor — Product Spec

Agreed with the project owner on 2026-11-29. This is the source of truth for what gets built.

## Product

- Free static website hosted on GitHub Pages. Public repo, MIT license.
- React + TypeScript + Vite. Save parser written in TypeScript. Auto-deploy with GitHub Actions on push to `main`.
- Runs fully in the browser. Nothing is uploaded, no analytics.
- English UI. Dark theme inspired by the Sheikah Slate (deep blue + cyan glow). Own UI icons. Save thumbnails (`caption.jpg`) come from the player's own files.
  - **Revised 2026-12-01 (owner decision):** the game's real item icons are bundled in `public/items/` (one small WebP per item, sliced from Marc Robledo's savegame-editors sprite sheets by `scripts/build-icons.mjs`). Credited on the About page and in the README; excluded from the MIT grant in `LICENSE`. Before this revision the rule was "no Nintendo art bundled".
- "Not affiliated with Nintendo" disclaimer. Community data sources credited on an About page.
- Desktop browsers only.

## Opening saves

- First visit only: a "Where do you play?" guide. The choice is remembered. A header button ("Find my save folder") reopens it any time.
- Cards: nxnative, MacNativeGames (explain the per-user 32-hex subfolder), Ryujinx (macOS / Windows / Linux), yuzu-family emulators, real Switch via JKSV / Checkpoint dump. Each card: exact path + Copy button + short steps (macOS: in the folder picker press ⌘⇧G, paste, Enter — `~/Library` is hidden).
  - nxnative: `~/Library/Application Support/nxnative/01007EF00011E000/save`
  - MacNativeGames: `~/Library/Application Support/MacNativeGames/BotW/profile/save/<32 hex user id>`
- Player picks the **whole `save` folder** (slots 0–5). A single slot folder or a single `game_data.sav` also works (no comparison then). Drag-and-drop works everywhere.
- **Revised 2026-11-29 (technical constraint):** Chromium's File System Access blocklist forbids `~/Library` (macOS), `%APPDATA%`/`%LOCALAPPDATA%` (Windows) and `~/.config`, `~/.local/share` (Linux) — exactly where every supported port/emulator keeps saves. So in-place writing and "reopen last folder" are not possible for the main audience. Flow in every browser:
  1. Read via `<input webkitdirectory>` or drag-and-drop.
  2. Save = download the edited `game_data.sav` (+ backup zip the first time).
  3. "Put it back": a copy-paste Terminal / PowerShell command built from the known platform path; it refuses if the slot file changed since loading (mtime check) and stamps a known mtime so the next save can be checked too. Hand steps as alternative.
  4. "Open with direct saving" (FSA) stays as an enhancement for folders Chrome allows (copied folders, SD cards).
- Read all Switch versions. Editing verified on header 0x4730 (1.8 / 1.9 layout, 1,027,248 bytes — what the 1.9.0 ports use); other known Switch versions are editable with a warning because every write checks that the flag exists with the expected size. Wii U / Cemu rejected.

## Save picker

- Newest first. "NEWEST" badge. Relative time ("12 min ago") + exact date/time. Time comes from `caption.sav` `LastSaveTime_*` (local wall-clock time encoded like Unix seconds), falling back to file time.
- Autosave vs manual save, location name, playtime, hearts, rupees, Divine Beasts done, thumbnail.
- Ignores foreign files in slot folders (e.g. `game_data_bak.sav`).

## Safety

1. Before the first write to a slot: auto-download a backup zip of the original slot (`BotW-backup-slot<N>-<date>.zip`).
2. Refuse to overwrite if the file's modified time changed since it was loaded (the game saved meanwhile) — enforced by the put-back command or the direct writer.
3. "I closed the game" confirmation before saving.
4. Restore page: open a backup zip → re-downloads its files with a put-back command (or hand steps).

## Editor

Rupees, Mons, hearts, stamina, weapons / bows / shields (durability + bonus modifiers), arrows, materials, food, armor + upgrade level, inventory slot counts, horses, Korok seed count, key items / runes, DLC items (Master Trials + Champions' Ballad).

Added 2026-12-01: item pictures, and beginner stats next to every item (attack, durability, guard, defense per upgrade tier, armor effect, hearts restored, cooking effect). The Add item dialog also shows the in-game description, sell price and the other pieces of an armor set.

## 100% tools

Koroks (900), Shrines (120, DLC separate), Locations (/187), side quests (76), shrine quests (42), main quests, memories (18), Hyrule Compendium (385 + 9 DLC), Hinox / Talus / Molduga (40/40/4; Lynels listed, not trackable), Divine Beasts, towers. Each tool lists missing items with region + coordinates, nearest to Link's saved position first. Korok rows show the puzzle type and nearest named place (wiki hint text was not license-clean, so it is not shipped).

### Map stamps (in-game map)

- Stored in `MapApp_MapIconNo` (s32 ×200) + `MapApp_MapIconPos` (vec3f ×200). Empty slot: icon -1, pos (-100000, 0, 0). Keep slots packed. Game shows at most 100 stamps; pins are values 37–41 (one of each).
- Flow: category → region → editor shows "23 missing here, 56 stamps free" → fills free slots, nearest to Link's saved position first. Only unfinished items, never duplicates of stamps already there.
- Icons (only certain values): leaf (34) = Korok, star (31) = shrine, skull (33) = boss, chest (32) = other.
- Never touch the player's own stamps or pins. Editor stamps are recognized as: the category's icon within 2 m (X/Z) of a known target. Stamps from other editors (a few metres off) count as the player's own.
- On open: "N stamped items are done now" → one button removes them and refills freed slots from the same category/region. Also "Remove all editor stamps".

### Mark as done (cheat)

Per item and bulk, behind confirmation + backup. Only where the game's full change is known (derived by diffing real saves): Koroks (flag + `HiddenKorok_Number` + Korok Seed), shrines (Clear/Enter/Open/Location + `DungeonClearCounter` + Spirit Orb), locations, Hinox/Talus/Molduga (+ defeat counters), Compendium. Quests, memories, Divine Beasts and towers stay guide-only.
