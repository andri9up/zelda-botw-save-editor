# 100%-completion datasets: sources, methods, verification

Research date: 2026-11-29. Data files are in `src/data/`. The throwaway build and validation scripts lived in `/tmp/botw-data/scripts` and are not shipped. They can be rebuilt from the sources below.

## Files

| File | Entries | "Done" test (slot value) |
|---|---|---|
| `koroks.json` | 900 (567 ground, 333 fly) | `flag` (bool) is 1 |
| `shrines.json` | 136 (120 base, 16 DLC) | `clearFlag` (bool) is 1. `discoverFlag` (s32) ≠ 0 means discovered. `enterFlag` (bool) means entered |
| `locations.json` | 187 | `flag` (s32) ≠ 0 |
| `towers.json` | 15 | `flag` `MapTower_NN` (bool) is 1. `locationFlag` `Location_MapTowerNN` (s32) ≠ 0 means visited |
| `bosses.json` | 111: Hinox 40, Talus 40 + 1 DLC, Molduga 4 + 1 DLC, Lynel 25 | `flag` (bool) is 1. Lynels have no flag |
| `quests.json` | 152: main 15 (+5 DLC), side 76 (+13 DLC, +1 collab), shrine 42 | `flag` (bool) is 1 |
| `memories.json` | 18 memories + 1 `final` entry | `flag` (bool) is 1 |
| `divine-beasts.json` | 4 beasts (x/y/z = before liberation, `clearedPos` = after) + 3 `final` entries (Master Sword, awakened Master Sword, Calamity Ganon) | `flag` (bool) is 1 |
| `compendium.json` | 394 (385 base numbered 1–385, 9 DLC with `no: null`) | `flag` `IsRegisteredPictureBook_<actor>` (bool) is 1 |
| `regions.json` | 15 | area centroid of the region, for sorting |

All coordinates are world X/Y/Z in metres, the same space as objmap: X runs west→east, Z runs north→south, Y is height. They are rounded to 0.01.

## Regions: method (authoritative)

`region` is the game's own tower-area map, `Ecosystem/MapTower.beco`. It is a run-length grid; the area number is looked up at (X, Z). Area index i belongs to tower `MapTower_{i+1:02d}`:

01 Hebra, 02 Tabantha, 03 Gerudo, 04 Wasteland, 05 Woodland, 06 Central, 07 Great Plateau, 08 Dueling Peaks, 09 Lake, 10 Eldin, 11 Akkala, 12 Lanayru, 13 Hateno, 14 Faron, 15 Ridgeland.

Tower names come from `LocationMarker.msyt` `Tower01..15`. The objmap backend (radar) uses the same file and the same order.

**Correction to the brief:** `MapTower_01` is Hebra Tower. Great Plateau Tower is `MapTower_07`. Evidence:
- The Tower01 marker sits at X −2173, Z −2034.
- `MapTower_07` is 1 in all six fixture slots.
- In every slot, `MapTower_NN` is set exactly when `Location_MapTowerNN` ≠ 0.

Cross-check: my reader returns radar's region for all 900 koroks (0 mismatches). Radar's region was queried through its FTS column `region:"…"`.

`regions.json` centroids are the mean of all 10 m grid cells belonging to each area. `areaKm2` is the cell count × 100 m².

## Sources and licenses

| Source | Used for | License |
|---|---|---|
| [leoetlino/botw](https://github.com/leoetlino/botw) | `GameData/Flag/*.yml` (all 44,887 flag names + types), `Map/MainField/Static.mubin.yml` and `Map/AocMainField/Static.mubin.yml` (KorokLocation, LocationMarker, LocationPointer), `Map/MainField/Location.mubin.yml` (area labels), `Quest/*.quest.yml`, `Message/Msg_USen` (shrine, location, actor and memory names), `Ecosystem/MapTower.beco`, `EventFlow/*.bfevfl` (strings only) | No license file. These are the game's own parameter files: facts, used with credit. The files themselves are not redistributed. |
| [MrCheeze/botw-tools](https://github.com/MrCheeze/botw-tools) `ActorInfo.product.xml` | Compendium `sortKey` + actor profile, which give the category and number | No license (game data) |
| [zeldamods/radar](https://github.com/zeldamods/radar), the objmap backend: `https://radar.zeldamods.org/objs/<map>?q=…&withMapNames=true`, `/obj/<objid>` | Placements not in Static.mubin: bosses, Lynels, RememberTags (exact `data.Translate`); korok `korok_type` and `korok_id`; cross-check of region | No license. API facts only, no code copied. objmap frontend ([zeldamods/objmap](https://github.com/zeldamods/objmap)) is GPL-3.0; nothing from it is used. |
| [marcrobledo/savegame-editors](https://github.com/marcrobledo/savegame-editors) `zelda-botw.data.js` | Cross-check: the 187-location hash list, the Hinox/Talus/Molduga hash lists (40/40/4), and the 385 + 9 DLC compendium split | MIT |
| [lud99/botw-unexplored](https://github.com/lud99/botw-unexplored) `source/Data.cpp` | Cross-check only. Its korok hint sentences (Zelda Dungeon wiki prose, no license) were **not** shipped. | No license |
| [d4mation/botw-unexplored-viewer](https://github.com/d4mation/botw-unexplored-viewer) | Cross-check of names and positions only | MIT |
| [Revivedx/SavageWindRecomp](https://github.com/Revivedx/SavageWindRecomp) `runtime/achievements_sets.h` | Cross-check of the compendium creatures (83) and materials (36) membership | NOASSERTION. Lists of game flag names only |

[MrCheeze/botw-waypoint-map](https://github.com/MrCheeze/botw-waypoint-map) (no license) and zeldaret/botw (no license) were not needed: the Static.mubin files hold the same data first-hand. The wikis (zeldawiki.wiki, zelda.fandom.com, zeldadungeon.net) block automated fetches (Cloudflare 403 / 402), so no wiki text was used except via lud99.

## Save format reminders

Each entry is `u32 crc32(name)` followed by `u32 value`. Every name below was verified to be present by hash.

`MainField_IsDefeat_*` flags live in `revival_bool_data`, but they have `ResetType: 0` and `IsOneTrigger: true`, so blood moons do **not** clear them. Their GameData `Category` field is 8 for Hinox, 9 for Molduga and 10 for Talus.

## Per-category notes

### Koroks
- Flag `MainField_Npc_HiddenKorok{Ground|Fly}_<HashId>` (bool, ResetType 0).
- Coordinates come from `Static.mubin` `KorokLocation[].Translate`, which is where the korok appears. `kind` comes from `PlacementType` (Ground/Air).
- `puzzle` is radar's `korok_type` (e.g. "Rock Pattern", "Pinwheel Balloons"); all 900 have one. `objmapId` is radar's `korok_id` (e.g. "H03").
- `near` / `nearDist` = nearest named completion location (from `locations.json`) and its X/Z distance in metres, computed by us. Replaces the unlicensed hint text.

### Shrines
- Index NNN → `Clear_DungeonNNN` (bool), `Enter_DungeonNNN` (bool), `Location_DungeonNNN` (s32, ≠ 0 means discovered).
- `name` comes from `DungeonNNN_master` and `subtitle` from `DungeonNNN_sub` in `Dungeon.msyt`.
- **Correction to the brief:** index 000 is Tah Muhl ("Passing the Flame"), not Ja Baij. The indices are internal and do not follow any in-game order.
- Coordinates come from the AocMainField Static `LocationMarker` (Icon Dungeon), which holds all 136. That is the map icon, which is the right point for stamps.
- **120–135 = the 16 Champions' Ballad shrines** (`dlc: true`).
- **136** has flags (`Clear/Enter/Location/Open_Dungeon136`, `CompleteTreasure_Dungeon136`) but no name, no marker, and an empty map (`CDungeon/Dungeon136` muunt is 76 bytes). It is an unused placeholder, left out of the dataset. It is unrelated to `Clear_FinalTrial`.
- `shrineQuest` (42 links, each to a distinct shrine). The `shrineQuestLink` method is one of:
  - `dependency` (13): the quest yml has `StepDependencyFlags: Open_DungeonNNN`. The quest is gated on that shrine being opened. This pattern agreed with every case that could also be checked by placement.
  - `placement` (26): one rule for all 26. If the quest's last-step `IndicatorActors` location is within 50 m of a shrine marker, that shrine wins. Otherwise the shrine closest to any radar placement whose data mentions the quest id wins (these are the LinkTags and EventTags of the quest set-piece). Under this rule The Perfect Drink goes to Misae Suma (indicator 6 m, placements 3 m). A majority vote would have picked Daqo Chisay, but those 33 placements are never closer than 54 m.
  - `landmark` (3): Spring of Wisdom → Jitan Sa'mi, Spring of Power → Tutsuwa Nima, Serpent's Jaws (Spring of Courage) → Shae Katha. Each is the shrine nearest the named location marker (38–68 m).
- The least certain links are the ones where only one signal is tight: `GodTree` → Kuhn Sidajj (indicator 232 m away, placements 1 m) and `Gerudo_CarryIce` → Misae Suma.
- In-save cross-check: `DungeonClearCounter` (s32) = 30 in slot 1, the same as the count of `Clear_Dungeon000..119` set.

### Locations: 187 vs "226"
- The 187 are exactly the distinct non-shrine `SaveFlag`s on MainField `Static.mubin` `LocationMarker` (215 entries) and `LocationPointer` (131 entries). This is the same set as marc's 187 hashes (0 differences).
- **226 = (215 − 120 shrine markers) + 131 pointers.** That is the number of non-shrine map name entries. It differs from 187 because:
  - 13 flags sit on several markers. Villages (Rito, Gerudo, Kakariko, …) have unnamed shop and inn icons that share the village flag. Each Divine Beast has 2 markers, and Tanagar Canyon Course has 2 pointers.
  - One pointer has no SaveFlag.

  So guides that say "226 locations" are counting map entries; the save tracks 187 visit flags. Which number the in-game completion % uses was not found in the decomp, so that is inference.
- The game has 200 non-dungeon `Location_*` flags. The 13 outside the 187 have no map marker (e.g. `Location_Hatago001`, `Location_LakeHylia`, `Location_HyruleCastle_Room_4`).
- Value: s32. Visited means ≠ 0; the value looks like a visit counter (e.g. Hateno = 57).
- Name and coordinates: when a flag has several markers, the one whose `MessageID` equals the flag suffix is used (the village or beast marker, never a shop). The name comes from that marker's `MessageID` in `LocationMarker.msyt`.
  - 21 flag names differ from their `MessageID`:
    - `Location_MapTower01..15` → `Tower01..15`
    - `Location_HyruleCastleTown` → `CastleTownMark`
    - `Location_TamourHatago2` → `TamurulHatago_02`
    - `Location_WisdomFountain` → `WiseFountain`
    - `Location_WeaponCureSpring_02..04` → `WeaponCureSpring`
  - The four Tarrey Town shop flags (`Location_UMiiVillageShop*`) have icons but no text, so their names were made up ("Tarrey Town Inn" etc.) and marked `nameSynthesized: true`.
  - The three extra Great Fairy flags (`Location_WeaponCureSpring_02..04`) all display as "Great Fairy Fountain".
- `source` records whether the point is a `pointer` or a `marker:<Icon>`. Village and label markers can have an odd Y (Kakariko is −18); only X/Z matter for stamps.
- The AocMainField Static has 132 pointers, one more than MainField. That DLC pointer is not part of the 187.

### Towers
`MapTower_NN` (bool) is the activated tower. Coordinates come from the Tower `LocationMarker`. See the Regions section for the numbering.

### Bosses
- Per-instance defeat **is** stored: `MainField_IsDefeat_<Actor>_<HashId>` (bool). botw-unexplored reads the same flags; it takes the hash lists from marc's `DEFEATED_HINOX/TALUS/MOLDUGA`.
- Medal sets: Hinox 40 = Giant_Junior 7 (Hinox), Giant_Middle 16 (Blue Hinox), Giant_Senior 7 (Black Hinox), Giant_Bone 9 + Giant_Bone_AllDay 1 (Stalnox). The `Giant_Bone_AllDay` Stalnox is up in daytime too.
- Talus 40 = Golem_Junior 11 (Stone Talus), Golem_Middle 12 (Luminous), Golem_Senior 7 (Rare), Golem_Fire 5 (Igneo), Golem_Ice 5 (Frost).
- Molduga 4.
- DLC extras with flags (`dlc: true`): Igneo Talus Titan (`Enemy_Golem_Fire_R_667761767`) and Molduking (`Enemy_SandwormR_1755179653`). Neither is in marc's lists, so they stay out of the 40/40/4 totals.
- **Lynels are not trackable per instance.** There is no `IsDefeat` flag. The `MainField_Enemy_Lynel_*` flags are `ResetType: 1`, so blood moons clear them. They are listed without `flag`. 25 static placements: 6 Lynel, 8 Blue-Maned, 10 White-Maned, 1 Silver.
  - `levelScaled: true` means the placement upgrades with world level, so the colour seen in game may differ.
  - One White-Maned Lynel has `masterModeOnly: true` (`IsHardModeActor`).
- `AocField` also has Hinox, Talus and Lynels with IsDefeat flags. Those are Trial of the Sword rooms (round coordinates in A-1/B-2, Y≈300), not the overworld, so they are excluded.
- Coordinates are the exact `data.Translate` from radar `/obj/<id>`. `bossLabel` is the game's unique boss-bar label.
- Slot 1 has 2 Hinox flags set; the in-save `Defeated_Enemy_Giant_{Junior,Middle}_Num` counters are 1 + 1.

### Quests
- Source: `Quest/*.quest.yml`. `Type: Main` → `main`, `Sub` → `shrine`, `Mini` → `side`. `AocVersion` present → `dlc: true`.
- Quests without a `QL_<id>_Name` text are dropped. These are 18 helper quests that never appear in the Adventure Log (minigames, `TutorialDungeon`, `*_mini`).
- **Completion flag** = `<id>_Finish` or else `<id>_Finished` (bool). Exactly one exists for every quest, checked against GameData and the save. The suffix varies: e.g. `Electric_Relic_Finished`, `GerudoMiniJewel_Finished`, `Gerudo_CarryIce_Finished`. The other step flags are `<id>_Ready`, `<id>_Activated` and per-step `<id>_<Step>`.
- Counts: main 15 + 5 DLC (Champions' Ballad). Side 76 + 13 DLC (EX quests, incl. EX Trial of the Sword) + 1 collab: `bf2_collabo` "[Xenoblade Chronicles 2]" (`collab: true`; it is the 77th titled non-DLC Mini quest). Shrine 42.
- `giver` is the `Orderer` actor's display name (NPC.msyt). Coordinates come from the quest's `Location` field, mapped to a location marker or pointer, else a LocationTag, else an area label from `Location.mubin` (`coordSource: "areaLabel"`, Y = 0). Two quests have no position: A Gift from the Monks and the Xenoblade quest.
- Shrine quests carry `shrineIndex`.
- Divine Beast note: `Fire_Relic_Finished` = 0 while `Clear_RemainsFire` = 1 in slot 1. Why the quest flag lags is unexplained, so the beast "done" state uses `Clear_Remains*`.

### Memories
- 13 photo spots are the radar `RememberTag` placements. Each has `UniqueName: DemoNNN_0`, NNN = 126–138.
- `EventFlow/RememberTag.bfevfl` sets `IsPlayed_DemoNNN_0` for its spot, and `Demo309_2.bfevfl` (album replay) keys each memory on the same flags. Done = `IsPlayed_DemoNNN_0` = 1.
- Titles: the demo-to-title mapping comes from each demo's subtitle text (`DemoMsg/DemoNNN_0.msyt`) matched against the PauseMenu memory titles and descriptions. Examples: Demo126 is the knighting with Champions' chatter → Subdued Ceremony. Demo138 is "Link, save yourself! Go!" → Zelda's Awakening.
- **13th memory:** Demo134, Father and Daughter, at Hyrule Castle (`thirteenth: true`). This is inferred. Both `RememberTag.bfevfl` and `Demo309_2.bfevfl` handle Demo134 apart from the other 12 spots. In addition, `PictureMemory_Spot_Int` has `InitValue` 12 and `MaxValue` 12.
- 4 Champion memories: Demo150 Daruk's Mettle, 151 Revali's Flap, 152 Mipha's Touch, 153 Urbosa's Hand. Done = `IsPlayed_Demo15N_0`. Nothing in the event flows calls them except the album replay. They appear to play when Link **first boards** the beast. In all six fixture slots, `IsPlayed_Demo15N_0` is set exactly when `Enter_Remains*` is set, including slots where Vah Rudania is entered but not cleared. Coordinates are the beast's pre-liberation marker (the one whose `WarpDestPosName` is `Entrance_1`).
- The Master Sword memory: `IsPlayed_Demo109_1`, called from `Get_MasterSword.bfevfl`. Coordinates are the Korok Forest marker.
- `pauseMsgOrder` is the order of the titles in `PauseMenu_00.msyt` 0041–0058. That is message-file order, not the in-game memory number.
- The `final` entry is `IsPlayed_Demo139_0`, the secret ending after all 18.
- `IsGet_MemoryPhoto_000..013` are the Sheikah Slate photos (12 set in every fixture), not recalled memories.

### Divine Beasts and the endgame
- Beast done = `Clear_Remains{Water,Fire,Wind,Electric}`. Each beast has two map markers. The one with `WarpDestPosName: Entrance_1` is the active beast; it gives x/y/z here and in `locations.json`. The one with `WarpDestPosName: Clear_Remains*` is where the beast perches after liberation; it is given as `clearedPos`. Also listed per beast: `enterFlag` (`Enter_Remains*`), the Blight flag `Die_PGanon*`, the quest flag `*_Relic_Finished`, the location flag, and the marker coordinates.
- Master Sword: `Get_MasterSword_Finish`. Related flags: `IsGet_Weapon_Sword_070`, `IsPlayed_Demo109_1`.
- Awakened Master Sword (DLC): `Open_MasterSword_FullPower`.
- Calamity Ganon: `GanonQuest_Finished`. Related counters: `Defeated_Priest_Boss_Normal_Num`, `Defeated_Enemy_GanonBeast_Num` (s32 > 0).
- These are hash-verified only. **None of the 6 fixture slots has beaten the game**, so the values are untested.

### Compendium
- Registration is per slot: `IsRegisteredPictureBook_<actor>` (bool) in `game_data.sav`. `PictureBookSize_<actor>` (s32) is the photo's JPEG length; it is −1 when there is no photo. `IsNewPictureBook_<actor>` (bool) is the "new" marker.
- The photos are **shared by all slots**: the save root's `pict_book/<actor>.jpg`. Each file is padded to 20,480 bytes and the real JPEG length is the slot's `PictureBookSize_<actor>`.
- In the fixtures, 29 entries are registered in every slot and 26 have a photo; the 26 jpg files are exactly those. The 3 without a photo are `Item_Fruit_J`, `Item_Mushroom_H` and `Item_PlantGet_H`.
- Numbering:
  - The categories come in tab order: creatures, monsters, materials, equipment, treasure.
  - Within each category, entries are sorted by ActorInfo `sortKey`.
  - Category membership is decided by actor profile: Horse, Prey, `Animal_Insect_*`, `Item_FishGet_*` and `Item_InsectGet_*` are creatures (83). Item and CapturedActor (honey) are materials (36). Weapons and arrows are equipment (184). Ore deposits and the treasure chest are treasure (4). Everything else is monsters (78).

  This gives 385 base entries. Only #1–9 were checked against known numbers (1 Horse, 6 Donkey, 7 Sand Seal, 8 Patricia, 9 Bushy-Tailed Squirrel). The category order and the boundaries between categories are untested, and there was no independent full numbered list to compare against.
- The 9 DLC entries are the Master Mode golds and Sky Octorok, Igneo Talus Titan, Molduking, Monk Maz Koshia and the One-Hit Obliterator. They have `no: null` and `dlc: true`, and keep their `sortKey` so the app can slot them in. How the game numbers them with DLC installed is unverified.
- Names come from ActorType msyt `<actor>_Name`.

## Verification (slot 1 = `fixtures-local/nxnative-save/1/game_data.sav`, read-only)

Every flag in every dataset is present by hash: **0 missing**. Set counts in slot 1:

| Category | Set in slot 1 | Cross-check |
|---|---|---|
| Koroks | 14 / 900 | `HiddenKorok_Number` = 14 |
| Shrines cleared (base) | 30 / 120 (33 discovered); DLC 0 / 16 | `DungeonClearCounter` = 30 |
| Locations visited | 66 / 187 | |
| Towers active | 8 / 15 (Wasteland, Central, Great Plateau, Dueling Peaks, Lake, Eldin, Lanayru, Hateno) | `MapTower_NN` matches `Location_MapTowerNN ≠ 0` for all 15 |
| Hinox / Talus / Molduga | 2 / 40, 0 / 40, 0 / 4 | `Defeated_Enemy_Giant_*_Num` = 1 + 1 |
| Main / side / shrine quests | 9 / 15, 10 / 76, 2 / 42 | |
| Memories | 7 / 18 (4 photo + 3 champion) | `PictureMemory_Spot_Int` = 8 = 12 − 4 photo spots recalled (init 12) |
| Divine Beasts | 3 / 4 (Ruta, Rudania, Naboris) | Blights `Die_PGanon*` agree |
| Compendium | 29 / 385 registered, 26 with photo | 26 files in `pict_book/` |

## Known gaps and uncertainties

1. **Korok hints:** dropped (unlicensed wiki prose). `puzzle` + `near` are shipped instead.
2. **Memories:** the event flows were only inspected through their strings, because installing a bfevfl parser was not permitted in this session. The following are inferred from flag patterns across the 6 slots, not read from flow logic:
   - The 13th-memory link (Demo134) and the Champion trigger (first boarding).
   - `PictureMemory_Spot_Int` as a remaining-spots countdown (init 12, slot 1 = 8 with 4 spots recalled).
3. The memory numbering and the Master Sword memory flag (`IsPlayed_Demo109_1` rather than `_0` or `_2`) are inferred, not value-verified: no fixture has drawn the sword.
4. The Calamity Ganon, Master Sword and DLC completion flags are hash-verified only (no fixture has finished them).
5. Compendium numbers are derived (category order + `sortKey`), with 5 anchors checked; DLC numbering is unknown.
6. Shrine-quest links: 26 are placement-derived. The least certain are Daqo Chisay ← The Perfect Drink and Kuhn Sidajj ← Trial of Second Sight.
7. "226 locations": the formula fits exactly, but whether the in-game completion % counts 226 entries or 187 flags is not confirmed from code.
8. Lynels: the list is the 25 static MainField placements from radar. Lynels that only appear through spawn tables (if any) are not included, and per-instance defeat cannot be tracked.
