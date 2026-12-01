# BotW Switch save format: reference

Research notes for the save editor. Every claim carries a tag:

- **VERIFIED**: checked against the fixture saves in `fixtures-local/nxnative-save/` (the value seen is given), or read directly from game code or data where noted.
- **UNVERIFIED**: from community sources or inference, not confirmed on our files.

A flag that reads 0 in every fixture only proves that it exists and has the stated type. Its meaning stays UNVERIFIED and is marked "present, 0 seen".

Sources are listed at the end. Data files written alongside this document:

- `src/data/items.json`: item catalog (section 4.9)
- `src/data/location-names.json`: location key to English name (section 5.2)

Fixture facts used throughout: 6 slots, all 1,027,248 bytes, header `0x4730`. Slot 1 is the manual save, the others are autosaves. The extra files `0/game_data_bak.sav` and `1/game_data_bank.sav` are foreign files that are not part of the game; the bank file contains editor-made values.

---

## 1. Version detection

### 1.1 File layout (VERIFIED)

```
0x00  u32  save version (see table)       fixture: 0x00004730
0x04  u32  marker, always 0xFFFFFFFF      fixture: 0xFFFFFFFF
0x08  u32  always 1                        fixture: 0x00000001
0x0C  N x { u32 crc32(flagName), u32 value }
EOF   u32  0xFFFFFFFF footer
```

- `(size - 12) % 8 == 4`. The last 4 bytes are a `0xFFFFFFFF` footer, not an entry. This is VERIFIED on `game_data.sav`, `caption.sav` and `option.sav`. Do not read the footer as an entry. Writers must leave it in place.
- **No checksum** (VERIFIED). The file holds nothing but the 12-byte header, (hash, value) pairs and the constant footer, so no field could carry a checksum. The header and footer are identical across all 8 fixture files whatever their contents. Marc Robledo's editor writes values in place and recomputes nothing.
- `caption.sav` (1,528 bytes) and `option.sav` (920 bytes) use the same header (`0x4730/0xFFFFFFFF/1`), the same entry format and the same footer (VERIFIED).

### 1.2 Version table (Switch)

The header word identifies the version; the file size alone is ambiguous. The table comes from zeldamods "Save Files" and Marc Robledo's editor (`zelda-botw.js`, `Constants.VERSION/FILESIZE/HEADER`). It is UNVERIFIED except the row we have fixtures for.

| Game version | Header (u32 @0) | game_data.sav size | Notes |
|---|---|---|---|
| 1.0.0 | 0x24E2 | 896,976 | |
| 1.1.0 | 0x24EE | 897,160 | |
| 1.1.1 / 1.1.2 | ? | ? | missing from both sources |
| 1.2.0 | 0x2588 | 897,112 | |
| 1.3.0 | 0x29C0 | 907,824 | |
| 1.3.1 | 0x2A46 | 907,824 | |
| Kiosk demo | 0x2F8E | 916,576 | Marc only |
| 1.3.3 | 0x3EF8 | 1,020,648 | |
| 1.3.4 | 0x3EF9 | 1,020,648 | |
| 1.4.0 / 1.4.1 | 0x471A | 1,027,208 | |
| 1.5.0 | 0x471B | 1,027,208 | |
| 1.5.0 variant ("v1.5*") | 0x471B | 1,027,248 | Marc only; same size as 1.8/1.9 |
| 1.6.0 | 0x471E | 1,027,216 | |
| 1.6.0 variants | 0x0F423D / 0x0F423E / 0x0F423F | 1,027,216 | Marc only, origin unknown |
| **1.8.x / 1.9.0** | **0x4730** | **1,027,248** | Marc: "botw v1.9 shares the same header as 1.8". **Fixtures: VERIFIED header and size.** |

Marc also accepts any size from 896,976 to 1,500,000 bytes when the header matches a known value, and reports such files as "mod". Our parser should do the same in read-only mode.

### 1.3 Correction: the fixtures are not the 1.6.0 layout (VERIFIED)

The brief described the fixtures as a "v1.6.0-layout port". They are not. Header `0x4730` with 1,027,248 bytes is the **1.8/1.9 layout**. It is 32 bytes (4 entries) larger than 1.6.0:

- Our flag database (leoetlino/botw `GameData/Flag`, `System/Version.txt` = 1.6.0, AoC 3.0) has 43,723 flags with `IsSave: true`.
- 55 of those live in `caption.sav` or `option.sav` instead of `game_data.sav`.
- `game_data.sav` holds 43,672 distinct hashes: 43,723 − 55 + **4 hashes unknown to the 1.6.0 DB**. Those 4 are new in 1.8/1.9. Each is a single entry with value 0 in every fixture: `0x62133C14`, `0x8DAFA42C`, `0xCF031EFD`, `0xFA050B46`. Their names are unknown. Leave them alone.

The MacNativeGames port documents itself as "BotW 1.9.0" (`games/botw/assets/expected-v1.9.0.json`). Which version the nxnative install runs is not recorded on disk. The header shows only that it is 1.8 or 1.9.

**1.9.0-era ports therefore use the 1.8/1.9 layout (0x4730), not the 1.6.0 one.** Recommendation: allow editing only for header 0x4730 and size 1,027,248, which is verified. Keep 0x471E (1.6.0) read-only until we have a fixture. Because the format is name-hash based, a 1.6.0 file would very likely work too, but we have not tested one.

### 1.4 Wii U (reject)

UNVERIFIED (zeldamods, Marc): Wii U uses the same layout and the same header values, but every u32 is **big-endian**. Detection:

- Switch: `readU32LE(0)` is a known header and `readU32LE(4) == 0xFFFFFFFF`.
- Wii U: `readU32BE(0)` is a known header and `readU32BE(4) == 0xFFFFFFFF`. For example, the first bytes are `00 00 47 1B` on Wii U against `1B 47 00 00` on Switch.

The two cases cannot be confused, since no known header is a byte-swap of another. Show "Wii U / Cemu save, not supported".

---

## 2. Encoding

### 2.1 Entries (VERIFIED)

- Every entry is `u32 hash` + `u32 value`, little-endian. `hash = crc32(flagName)` (standard zlib CRC-32 of the ASCII name). Example: `crc32("CurrentRupee") = 0x23149BF8`. All 45,013 non-dummy names in the 1.6.0 DB match their hash.
- **Sorted** by hash, **unsigned ascending**. Fixture: 43,672 runs, strictly increasing.
- **No duplicates**: every hash appears as one contiguous run, and runs never repeat.
- **The layout is fixed per version.** All 8 fixture files (6 slots plus the 2 foreign backups, made 30+ hours of play apart) have an identical hash sequence of 128,404 entries. Every flag always exists, whatever its value. **Editing means overwriting values in place. Never insert or remove entries, and never change the file size.**
- Some `IsSave` flags are not in `game_data.sav`:
  - 14 are in `caption.sav` (section 5).
  - The rest are in `option.sav`: settings, `PlayReport_*`, `Nex*`, `TrackBlockFileNumber*`, `Option_LatestAoCVerPlayed`.
- For lookups, either binary-search the sorted hashes or build a `Map<hash, firstOffset>` once.

### 2.2 Value types (VERIFIED)

| Type | Entries per value | Encoding of the u32 value(s) |
|---|---|---|
| bool | 1 | 0 or 1 |
| s32 | 1 | two's complement. `-1` = `0xFFFFFFFF` (seen in `PorchItem_Value1` for armor) |
| f32 | 1 | IEEE-754 binary32, LE (e.g. `StaminaMax` = `0x44E10000` = 1800.0) |
| string32 | **8** | 32 bytes total |
| string64 | **16** | 64 bytes total |
| string256 | **64** | 256 bytes total |
| vector2f | 2 | x, y |
| vector3f | 3 | x, y, z (`PlayerSavePos` = 3 consecutive entries with the same hash) |
| vector4f | 4 | x, y, z, w (UNVERIFIED, no editor need) |

- **Strings.** The string is cut into 4-byte chunks, one per entry. Each chunk's 4 bytes sit in the value field **in file order**: character 0 is the first byte after the hash. Read as a LE u32, the first character is therefore the low byte. Example: `PlayerSavePosMapName` = `G-2`, raw value bytes `47 2D 32 00`. Strings are UTF-8, NUL-terminated and zero-padded to the full size. Horse names are UTF-8, and Marc's 2026-11 fix decodes after joining all chunks, since a character can span two chunks. The game holds strings in `FixedSafeString<N>`, so the maximum is N−1 bytes: 31, 63 or 255. Always write the full width and zero the tail.
- **Arrays.** The hash repeats for every entry of every element. Element *i* of an array whose type uses *k* entries per value starts at `runStart + 8·k·i`. Examples: string64 arrays use k=16 (`PorchItem[i]` at `runStart + 128·i`) and vec3f arrays use k=3 (`MapApp_MapIconPos[i]` at `runStart + 24·i`). VERIFIED for s32, bool, f32, vec2f, vec3f and string64 arrays.
- **Array sizes** are fixed by the flag definition, e.g. `PorchItem` has 420 elements. Sizes for every flag are in `GameData/Flag/*_array_data.yml` (count the `Values` list).

---

## 3. Flags by editor area

"UI" names the editor screen the flag belongs on. Values are slot 1, then the others where they differ. Ranges are `MinValue..MaxValue` from the 1.6.0 flag DB. Whether the game clamps to them on write is UNVERIFIED. Practical caps are noted.

### 3.1 Player stats (Home screen)

| Flag | Type | Meaning / units | Range | Fixture value | Status |
|---|---|---|---|---|---|
| `CurrentRupee` | s32 | Rupees | 0..999,999 | 1454 | VERIFIED |
| `CurrentMamo` | s32 | Mons | 0..999,999 | 0 | VERIFIED type and location, present, 0 seen |
| `MaxHartValue` | s32 | Max hearts in **quarter hearts** (4 = 1 heart). Start 12, game cap 120 (30 hearts) | 0..65535 | 36 (slots 1,5), 32 (others) | VERIFIED. Slot 4 to 5 adds +4 when Rudania's Heart Container is taken |
| `CurrentHart` | s32 | Current hearts, quarter hearts | 0..65535 | 36; 31 | VERIFIED |
| `StaminaMax` | f32 | Max stamina. 1000.0 = 1 wheel, each vessel +200. Start 1000, cap 3000 | 0..65535 | 1800.0 (1 wheel + 4 vessels) | VERIFIED value; cap UNVERIFIED |
| `StaminaCurrentMax` | f32 | Current stamina max (keep equal to `StaminaMax`) | | 1800.0 | VERIFIED value |
| `PlayReport_PlayTime` | s32 | Play time in **seconds** | | 100,081 (27 h 48 m) | VERIFIED: slot 5 (100,079) and slot 1 (100,081) differ by 2 s, matching their caption timestamps 09:17:11 and 09:17:13 |
| `HiddenKorok_Number` | s32 | Korok seeds **found** (100% counter, never decreases) | 0..900 | 14 | VERIFIED |
| `Obj_KorokNuts` (pouch item) | item | Korok seeds **held** (decreases when spent at Hestu) | ≤999 | 5 | VERIFIED. `KorokNutsNum` is a runtime-only flag (`IsSave: false`) and is not in the file |
| `DungeonClearSealNum` | s32 | Spirit Orbs held; mirrors pouch `Obj_DungeonClearSeal` | 0..124 | 2 | VERIFIED |
| `DungeonClearCounter` | s32 | Shrines cleared | | 30 | VERIFIED value |
| `Npc_Goddess_UtuwaSum` | s32 | Orbs spent at Goddess Statues (4 per upgrade) | | 28 | VERIFIED. 7 upgrades: 3 heart + 4 stamina, which matches 8 hearts (3 + 2 beasts + 3) and 1800 stamina |
| `WeaponPorchStockNum` | s32 | Weapon slots | 8..20 | 10 | VERIFIED |
| `BowPorchStockNum` | s32 | Bow slots | 5..14 | 7 | VERIFIED |
| `ShieldPorchStockNum` | s32 | Shield slots | 4..20 | 6 | VERIFIED |

Editing safety: when raising max hearts or stamina, also raise `CurrentHart` or `StaminaCurrentMax`. `Npc_Goddess_UtuwaSum` is cosmetic bookkeeping. UNVERIFIED: whether a mismatch matters.

### 3.2 Position, location and time (Home or a "Teleport" panel)

| Flag | Type | Meaning | Fixture | Status |
|---|---|---|---|---|
| `PlayerSavePos` | vec3f | Link's saved position. x = east, y = height, z = south. World ±5000 × ±4000 | `(1589.78, 485.51, -2427.17)` in slot 1; `(-2.99, 16.45, 68.70)` inside Rudania | VERIFIED |
| `PlayerSavePosMapType` | string32 | `MainField`, `MainFieldDungeon` (shrines and Divine Beasts), `AocField` (Trial of the Sword) | `MainField` / `MainFieldDungeon` | VERIFIED (first two) |
| `PlayerSavePosMapName` | string32 | Map grid cell `A-1`..`J-8` (MainField) or `DungeonNNN` / `RemainsFire` etc. (dungeon) | `G-2` / `RemainsFire` | VERIFIED |
| `PlayerSavePosAngleYDegree` | f32 | Facing, −360..360 | 97.6 / 200.0 | VERIFIED |
| `Horse_Pos`, `Last_Ridden_Horse_Pos` | vec3f | Horse positions | | VERIFIED type |
| `WM_Time` | f32 | Time of day in **degrees**: 360 = 24 h, **15 = 1 h**, so `hours = WM_Time / 15` | 70.29 = 04:41; 242.19 = 16:09 | VERIFIED (decomp `timeToFloat(h,m) = h*15 + m/4`) |
| `WM_NumberOfDays` | s32 | In-game day counter | 51 / 50 | VERIFIED value |
| `WM_TimeDivision` | s32 | 0 Morning_A (4–7), 1 Morning_B (7–10), 2 Noon_A (10–13), 3 Noon_B (13–17), 4 Evening_A (17–19), 5 Evening_B (19–21), 6 Night_A (21–24), 7 Night_B (0–4). Derived from `WM_Time` | 0 at 04:41, 3 at 16:09, 5 at 19:39 | VERIFIED. If `WM_Time` is edited, write the matching division |
| `WM_BloodyMoonTimer` | f32 | Time since the last Blood Moon | | present |

The **saved location name** shown on the save screen is not in `game_data.sav`. It is `SaveLocationName` / `SaveDistrictName` in `caption.sav` (section 5).

When moving Link, change `PlayerSavePos`, `PlayerSavePosMapType` and `PlayerSavePosMapName` together. Marc derives the grid cell from x/z: `col = 'A' + floor((x + 4974.629) / 9949.258 * 10)`, `row = 1 + floor((z + 3974.629) / 7949.258 * 8)`, clamped (UNVERIFIED in game).

### 3.3 Story progress (read-only display for the picker and the 100% page)

| Flag | Meaning | Fixture | Status |
|---|---|---|---|
| `Clear_RemainsWater` / `Clear_RemainsWind` / `Clear_RemainsFire` / `Clear_RemainsElectric` | Divine Beast Vah Ruta / Medoh / Rudania / Naboris completed. **Use these four for "Divine Beasts done".** | Water 1, Electric 1, Fire 1 in slots 1,5 (0 elsewhere), Wind 0 | VERIFIED |
| `Find_4Relic_1stClear` .. `4thClear` | Count of beasts cleared, in completion order | 1st–3rd = 1 in slot 1 | VERIFIED |
| `<Elem>_Relic_Finished` | Quest wrap-up flag. Set **later** than `Clear_Remains*`: in slot 1 `Fire_Relic_Finished` is 0 although `Clear_RemainsFire` is 1 | | VERIFIED |
| `GameClear` | **Calamity Ganon defeated**. Lives only in `caption.sav` | 0 | VERIFIED location, present, 0 seen |
| `Defeated_Enemy_GanonBeast_Num` | Dark Beast Ganon defeats | 0 | present, 0 seen |
| `IsGet_Weapon_Sword_070` | Master Sword ever obtained | 0 | present, 0 seen |
| `Get_MasterSword_Finish` | Master Sword quest done | 0 (`_Ready` = 1) | present, 0 seen |
| `MasterSwordRecoverTime` | f32 > 0 while the sword recharges. At load, a Master Sword with value ≤ 0 is refilled to full only if this is ≤ ε | 0.0 | VERIFIED type; logic from decomp |
| `Open_MasterSword_FullPower`, `MasterSword_Add_Power`, `MasterSword_Add_BeamPower` | Trial of the Sword results (awakened Master Sword) | 0 | UNVERIFIED meaning, present, 0 seen |
| `IsGet_PlayerStole2` + pouch `PlayerStole2` | Paraglider | 1 | VERIFIED |
| `IsGet_Weapon_Shield_030` + pouch `Weapon_Shield_030` | Hylian Shield (base durability 800, guard 90) | 0, not held | present, 0 seen |

Divine Beast completion is not one flag. Between slot 4 and slot 5 (the Rudania clear) the game changed:

- `Clear_RemainsFire`, `Find_4Relic_3rdClear`, `Fire_Relic_Dungeon`
- `Get_HeartUtuwa_Fire`, `MainFieldDungeon_Obj_HeartUtuwa_A_01_2224435968`, `MaxHartValue` +4
- `IsGet_Obj_HeroSoul_Goron` plus a new pouch key item `Obj_HeroSoul_Goron` (equipped)
- `IsPlayed_Demo116_0`, `IsPlayed_Demo161_0`, `BattleArena_Level2/3`, `GoronMini_ImportGem_Ready`
- position, time and play time

**Do not offer "mark beast done"** unless every one of these is replicated (UNVERIFIED whether that is sufficient).

### 3.4 Runes and key abilities

Runes are **not pouch items**. Their actors carry the `CanGetCollectSet` tag, and `PauseMenuDataMgr::addToPouch` returns early for that tag, so a rune exists only as an `IsGet_*` bool (VERIFIED: decomp, plus fixture pouch has no rune actors).

| Rune / ability | Flag(s) | Fixture | Status |
|---|---|---|---|
| Remote Bomb / + | `IsGet_Obj_RemoteBomb`, `IsGet_Obj_RemoteBombLv2` | 1 / 1 | VERIFIED |
| Magnesis | `IsGet_Obj_Magnetglove` | 1 | VERIFIED |
| Stasis / + | `IsGet_Obj_StopTimer`, `IsGet_Obj_StopTimerLv2` | 1 / 1 | VERIFIED |
| Cryonis | `IsGet_Obj_IceMaker` | 1 | VERIFIED |
| Camera | `IsGet_Obj_Camera` | 1 | VERIFIED |
| Sheikah Sensor / + | `IsGet_Obj_SheikSensor`, `IsGet_Obj_SheikSensorLv2` | 1 / 1 | VERIFIED |
| Album, Compendium, Slate upgrade | `IsGet_Obj_Album`, `IsGet_Obj_PictureBook`, `IsGet_Obj_SheikPadLv2` | 1 | VERIFIED |
| amiibo rune | `IsGet_Obj_AmiiboItem` | in **caption.sav** = 1 | VERIFIED |
| Master Cycle Zero (DLC 2) | `IsGet_Obj_Motorcycle`; fuel `Motorcycle_Energy` f32 0..1000 | 0; 1000.0 | present, 0 seen |
| Travel Medallion (DLC 1) | `IsGet_Obj_WarpDLC` + pouch key item `Obj_WarpDLC`. Dest `WarpDLC_DestPos` vec3f, `WarpDLC_DestDegree` | 0 | present, 0 seen. Decomp: if the DLC is owned and `IsGet_Obj_WarpDLC` is set, the game re-adds a missing medallion at load |

**Key items in slot 1** (`PorchItem[167..173]`, VERIFIED):

| Index | Actor | Item | Value1 | Equip |
|---|---|---|---|---|
| 167 | `Obj_DRStone_Get` | Sheikah Slate | 1 | 0 |
| 168 | `PlayerStole2` | Paraglider | 1 | 0 |
| 169 | `Obj_KorokNuts` | Korok Seed | 5 | 0 |
| 170 | `Obj_HeroSoul_Zora` | Mipha's Grace | 1 | 1 |
| 171 | `Obj_HeroSoul_Gerudo` | Urbosa's Fury | 1 | 1 |
| 172 | `Obj_DungeonClearSeal` | Spirit Orb | 2 | 0 |
| 173 | `Obj_HeroSoul_Goron` | Daruk's Protection | 1 | 1 |

Key items are not sorted by any fixed order; slot 1 shows the order obtained.

**Champion abilities** are pouch key items **and** flags (VERIFIED):

- Items: `Obj_HeroSoul_Zora` (Mipha's Grace), `_Gerudo` (Urbosa's Fury), `_Goron` (Daruk's Protection), `_Rito` (Revali's Gale).
- `PorchItem_EquipFlag = 1` means the ability is **enabled**. All three in slot 1 are 1.
- Each has an `IsGet_Obj_HeroSoul_*` flag.
- The DLC 2 upgraded forms are `Obj_DLC_HeroSoul_*`, with flags `IsGet_Obj_DLC_HeroSoul_*`. When the DLC is not owned, the game swaps a DLC soul back to the base actor. When it is owned and the IsGet flag is set, it swaps base to DLC (decomp `doAddToPouch`).
- At load the game re-adds a missing soul when `Clear_Remains<X>` is set (decomp `doLoadFromGameData`).

### 3.5 Horses (Horses screen)

Six parallel arrays of size 6 (VERIFIED types and values):

| Flag | Type | Meaning | Slot 1 |
|---|---|---|---|
| `Horse_ActorName` | string64[6] | Horse actor, which sets the coat and the base stats (table below) | `GameRomHorse02`, `GameRomHorse02`, `GameRomHorse23`, `''`, `''`, `''` |
| `Horse_UserName` | string64[6] | Player-given name, UTF-8 | 3 names set |
| `Horse_ReinsName` | string64[6] | Bridle actor | `GameRomHorseReins_00` × 3 |
| `Horse_SaddleName` | string64[6] | Saddle actor | `GameRomHorseSaddle_00` × 3 |
| `Horse_ManeName` | string64[6] | Mane actor (`Horse_Link_Mane`, `Horse_Link_Mane_00L` for the Giant Horse, others) | `Horse_Link_Mane` |
| `Horse_Familiarity` | f32[6] | **Bond**, 0.0..1.0 | 1.0, 0.9, 1.0, 0, 0, 1.0 |
| `Horse_IsFamiliarityChecked` | bool[6] | | 0 |
| `Horse_CollarType`, `Horse_FootType` | s32[6] | Coat and leg variant, 0..256 | 17/28/30, 0/2/1 |
| `Horse_RideTimeSec` | s32[6] | Seconds ridden | 1371, 590, 98 |
| `Horse_AmiiboUidHash` | string64[6] | amiibo horse (Epona) | '' |
| `Horse_ActiveIndex` | s32 | Horse currently out of the stable, −1..4 | 2 |
| `Horse_Is_Registration` | bool | | 1 |
| `DeadHorse_*` | [5] | Dead horses (for Malanya) | empty |

- Indices 0–4 are the 5 stable registrations (VERIFIED: 3 used).
- Index 5 holds leftover data in the fixture (mane, familiarity 1.0, collar 30) with an empty actor. Marc treats index 5 as "current untamed horse", allowing `GameRomHorseNushi` / `GameRomHorseBone` there and no name, saddle or bridle. UNVERIFIED.
- When changing the actor, also set the mane: Marc writes `Horse_Link_Mane_00L` for `GameRomHorse00L`, otherwise `Horse_Link_Mane`.

Horse gear actors:

| Bridle | Saddle | Name |
|---|---|---|
| `GameRomHorseReins_00` | `GameRomHorseSaddle_00` | Stable |
| `_01` | `_01` | Traveler's |
| `_02` | `_02` | Royal |
| `_03` | `_03` | Knight's |
| `_04` | `_04` | Monster |
| `_05` | `_05` | Extravagant |
| `_10` | `_10` | Ancient (DLC 2, "EX Ancient Horse Rumors") |

Marc also lists `Reins_06`, `Reins_00L`, `Saddle_06`, `Saddle_00L` and `Saddle_00S`. These are for special horses and have no English name.

Horse stats per actor, from `Actor/GeneralParamList/<actor>.gparamlist.yml`:

- `ASVariation`: speed class.
- `GearTopChargeNum`: spur (stamina) count.
- `Nature`: temperament. 0 looks like gentle, 2 like wild; UNVERIFIED.
- `General.Life`: horse HP.

The mapping to the stable's star ratings is UNVERIFIED.

| Actor | Name | Speed class | Spurs | Nature | Life |
|---|---|---|---|---|---|
| GameRomHorse | Horse (generic) | Normal | 3 | 2 | 220 |
| GameRomHorse00L | Giant Horse | Slow | 3 | 2 | 300 |
| GameRomHorse00S | Donkey | Normal | 3 | 0 | 120 |
| GameRomHorse01 / 04 | | Slow | 2 | 0 | 130 |
| GameRomHorse02 / 11 | | Slow | 3 | 0 | 130 |
| GameRomHorse03 | | Normal | 3 | 2 | 80 |
| GameRomHorse05 / 06 | | Normal | 4 | 2 | 80 |
| GameRomHorse07 / 10 / 14 | | Fast | 3 | 2 | 80 |
| GameRomHorse08 | | Slow | 3 | 0 | 160 |
| GameRomHorse09 / 15 | | Normal | 4 | 2 | 240 |
| GameRomHorse12 | | Normal | 4 | 2 | 250 |
| GameRomHorse13 | | Fast | 2 | 2 | 80 |
| GameRomHorse16 | | Slow | 3 | 0 | 150 |
| GameRomHorse17 / 18 | | Fastest | 3 | 2 | 110 |
| GameRomHorse19 | | Normal | 5 | 2 | 300 |
| GameRomHorse20 | | Fast | 5 | 2 | 220 |
| GameRomHorse21 / 22 / 23 | enemy horses (tameable) | Slow/Slow/Normal | 2/3/2 | 0 | 150/150/100 |
| GameRomHorseEpona | Epona | Fast | 4 | 0 | 220 |
| GameRomHorseZelda | White Horse | Normal | 5 | 2 | 220 |
| GameRomHorseNushi | Lord of the Mountain | Normal | 5 | 2 | 100 |
| GameRomHorseBone | Stalhorse | Normal | 3 | 0 | 100 |

### 3.6 DLC and Master Mode

The DLC entitlement itself is not stored in the save. These flags are:

| Flag | File | Meaning | Fixture | Status |
|---|---|---|---|---|
| `AoCVerAtLastPlay`, `LatestAoCVerPlayed` | game_data | DLC version at last play. 0x300 = AoC 3.0, both packs | 768 (0x300) | VERIFIED value; meaning UNVERIFIED |
| `Option_LatestAoCVerPlayed` | option.sav | Same, global | 0x300 | VERIFIED value |
| `AoC_HardMode_Enabled` | caption.sav | Save belongs to **Master Mode** | 0 | VERIFIED location, present, 0 seen |
| `IsLastPlayHardMode` | option.sav | Last played mode was Master Mode | 0 | VERIFIED location |
| `HardMode_HighScore` | game_data | | 0 | present |
| `BalladOfHeroes_*`, `BalladOfHero<Rito/Goron/Zora/Gerudo>_*`, `*_FinalTrial` | game_data | Champions' Ballad quest state | all 0 except some `FinalTrial_*_Trick` puzzle bools | present |
| `AoC_hero_memory_*` | game_data | DLC 1 "EX Hero's Path"-era memory quest | | present |
| Trial of the Sword | `Open_MasterSword_FullPower`, `MasterSword_Add_Power`, `MasterSword_Add_BeamPower` | | 0 | UNVERIFIED |

Master Mode slots: zeldamods says a profile holds "6 for normal mode (1 manual save and 5 autosaves)" and "2 for master mode (1 manual save and 1 autosave)". The folder numbers Master Mode uses are **UNVERIFIED**; the fixtures and the live nxnative folder have only 0–5. The picker should accept any numeric folder and use `AoC_HardMode_Enabled` from `caption.sav` to label Master Mode saves.

### 3.7 Captured memories (UNVERIFIED semantics)

| Flag | Slot 1 |
|---|---|
| `IsGet_MemoryPhoto_000` .. `_011` | all 1 |
| `IsGet_MemoryPhoto_012`, `_013` | 0 |
| `IsRepair_MemoryPhoto_013` | 0 |
| `PictureMemory_Spot_Int` (s32) | 8 |
| `PictureMemory_Ready` / `_Activated` / `_Finish` | 1 / 1 / 0 |
| `MemoryPhotoSaveLocationName[12]` / `MemoryPhotoSaveDistrictName[12]` (string256) | 9 of 12 location names non-empty |

How these encode "memory *n* recovered" could not be confirmed:

- `IsGet_MemoryPhoto_*` are all 1 while the quest is unfinished, so they probably mean "photo in album".
- `PictureMemory_Spot_Int` is **not** a recovered count. It is 9 in the two older backup files (play time 63,051 s and 64,243 s) and 8 in all six newer slots, so it went down. It may be the index of the photo the quest currently points at.
- `MemoryPhotoSaveDistrictName` is filled for all 12 entries, so these two arrays look like per-photo captions (where each photo was taken), not recovery state.
- Between the backups and the current slots, many `IsPlayed_Demo1xx_0` flags flipped 0→1 (e.g. Demo110, 113, 114, 123–125, 129, 150, 153, 158, 159). Some of these may be memory cutscenes, but the mapping from demo to memory is unknown.

This area belongs to the completion dataset. Treat it as read-only until checked against a save with a known memory count.

### 3.8 Hyrule Compendium (VERIFIED)

Three flags per entry actor (394 entries, including 9 DLC-only):

- `IsRegisteredPictureBook_<actor>` (bool): entry registered. Slot 1: 29 set.
- `IsNewPictureBook_<actor>` (bool): "new" badge.
- `PictureBookSize_<actor>` (s32): **byte size of the photo** `pict_book/<actor>.jpg`, or **−1** for no photo or the stock image.

Fixture: 26 entries have size > 0. Exactly the 26 files in `pict_book/` exist and the names match one to one. Each value equals the JPEG data length, i.e. EOI offset + 2 (e.g. `Enemy_Bokoblin_Middle` = 11330); all 26 checked. The files themselves are padded to 20,480 bytes. The 3 registered entries without a photo were registered another way, e.g. bought pictures.

The `pict_book/` folder is shared by all slots (zeldamods). Marc's "reset to stock" sets every size to `0xFFFFFFFF`, after which the jpgs can be deleted. Registering an entry without a photo: set `IsRegisteredPictureBook_<actor>=1` and leave the size at −1, which shows the stock image. UNVERIFIED in game.

### 3.9 `IsGet_*` flags (VERIFIED)

- `IsGet_<actor>` (bool) means "ever obtained". `addToPouch` sets it (via `setIsGetItem`) for the **same-group actor name** whenever an item enters the pouch, including runes and collect-set items.
- Fixture: every distinct actor in slot 1's pouch has `IsGet_<actor> = 1`.
- Upgraded armor also keeps the base tier's flag set (e.g. `IsGet_Armor_001_*` and `IsGet_Armor_002_*` are both 1).
- **When the editor adds an item, also set `IsGet_<actor> = 1`** so compendium and shop logic stay consistent.
- Heart Containers and Stamina Vessels: `IsGet_Obj_HeartUtuwa_A_01` and `IsGet_Obj_StaminaUtuwa_A_01` are 1, but these never stay in the pouch.

---

## 4. Inventory (`PorchItem`)

Source of truth: decomp `uking::ui::PauseMenuDataMgr` (`doLoadFromGameData`, `saveToGameData`, `doAddToPouch`, `getType`). All behaviour below is from that code, cross-checked against fixtures.

### 4.1 Arrays

| Flag | Type, size | Per pouch slot *i* |
|---|---|---|
| `PorchItem` | string64[**420**] | actor name |
| `PorchItem_Value1` | s32[420] | count / durability / dye (4.3) |
| `PorchItem_EquipFlag` | bool[420] | equipped (weapons/armor) or enabled (Champion abilities) |

420 = 20 swords + 14 bows + 6 arrows + 20 shields + 100 armor + 160 materials + 60 food + 40 key items. These are the per-category caps (`NumSwordsMax` etc.).

- **The list ends at the first empty name.** The loader `break`s, so anything after a gap is silently lost. Keep slots packed (VERIFIED in code; fixture has no gaps).
- When saving, the game clears every unused slot to `''`, `Value1 = 0`, `EquipFlag = 0`. Fixture: all slots from index 174 on are `''/0/0`.

### 4.2 Order rules (VERIFIED: code and fixture)

The game keeps one list grouped by type, in this order:

**Sword → Bow → Arrow → Shield → Armor (Head/Upper/Lower mixed) → Material → Food → KeyItem**

Fixture slot 1:

| Indices | Type |
|---|---|
| 0–9 | swords |
| 10–16 | bows |
| 17–22 | arrows |
| 23 | shield |
| 24–40 | armor |
| 41–129 | materials |
| 130–166 | food |
| 167–173 | key items |

The menu builds tab heads per category, and `getItemHead()` walks forward while the type matches. Out-of-order items create extra tabs (max 50, beyond which "the menu glitches"). Order inside a category is free; the player's sort button rewrites it.

**When adding an item, insert at the end of its category group and shift every later slot, including the parallel arrays.** This rewrites values only; the file size never changes.

Type classification (`getType`):

| Rule | Type |
|---|---|
| tag `Arrow` | Arrow |
| profile `WeaponSmallSword` / `WeaponLargeSword` / `WeaponSpear` | Sword |
| profile `WeaponBow` | Bow |
| profile `WeaponShield` | Shield |
| profile `ArmorHead` / `ArmorUpper` / `ArmorLower` | Armor |
| profile `HorseReins` | KeyItem |
| tag `CookResult` or `RoastItem` | Food |
| tag `Important` | KeyItem |
| anything else | Material |

`items.json` carries the resulting category.

### 4.3 `PorchItem_Value1` meaning (VERIFIED)

| Type | Value1 | Fixture example |
|---|---|---|
| Sword / Bow / Shield | **current durability × 100**. Full = `General.Life × 100`. The loader forces ≥ 1, except the Master Sword (`Weapon_Sword_070`) at 0 = recharging | `Weapon_Sword_052` 3800 = 38 / 60; `Weapon_Shield_008` 1200 |
| Arrow | count | `FireArrow` 38 |
| Armor, dyeable (tag `ArmorDye`) | dye colour 0 = none, 1..15 = colour. Any other value becomes 0 | `Armor_002_Head` 0 |
| Armor, not dyeable | −1 (the game forces this) | `Armor_148_Upper` −1, `Armor_026_Head` −1 |
| Material / Food / Key | count, clamped 0..**999** at load | `Item_Ore_H` 28; each cooked dish 1 |

The flag max is 6,553,500 (65535 × 100). Slot 1 holds `Weapon_Lsword_057` = 6,543,600 and `Weapon_Bow_036` = 6,510,900. These are editor-made values that the game accepted, so the game does not clamp durability to base Life at load (VERIFIED by the file existing; whether the game keeps such values after use is UNVERIFIED). Recommended editor cap: `(base Life + AddLife bonus) × 100`, since a Durability Up modifier legitimately raises a weapon above base Life. Offer an "allow up to 65535" advanced option.

Dye colours (Marc): 1 Blue, 2 Red, 3 Yellow, 4 White, 5 Black, 6 Purple, 7 Green, 8 Light Blue, 9 Navy, 10 Orange, 11 Peach, 12 Crimson, 13 Light Yellow, 14 Brown, 15 Gray (UNVERIFIED order).

Stack rules:

- Materials and food with the `CanStack` tag stack to 999 (`items.json` `stackable`). Cooked dishes (`CookResult`) do not stack: one slot each, value 1.
- Key items without `CanStack` are de-duplicated: a second copy is dropped.
- Spirit Orb count is capped to `DungeonClearSealNum` max (124).
- The Master Sword is de-duplicated.

### 4.4 Weapon modifiers (VERIFIED)

| Flag | Type, size |
|---|---|
| `PorchSword_FlagSp` / `PorchSword_ValueSp` | s32[**20**] |
| `PorchBow_FlagSp` / `PorchBow_ValueSp` | s32[**14**] |
| `PorchShield_FlagSp` / `PorchShield_ValueSp` | s32[**20**] |

**Index = ordinal of the item among swords (or bows, or shields), not the `PorchItem` index.** The 10th sword in the pouch uses `PorchSword_*[9]`. Fixture slot 1: sword #9 (`PorchItem[9]`, Torch) has `FlagSp = 0x80000008`, `ValueSp = 1527`. All others are 0.

`FlagSp` is a bit field (`act::WeaponModifier`):

| Bit | Name (game) | In-game bonus | Used by | ValueSp |
|---|---|---|---|---|
| 0x001 | AddAtk | Attack Up | swords, bows | +attack (int) |
| 0x002 | AddLife | Durability Up | all | +durability. `getAddLife() = value × 100`, in the same units as Value1 |
| 0x004 | AddCrit | Critical Hit | swords | 0 |
| 0x008 | AddThrow | Long Throw | swords | multiplier × 1000 (1527 = ×1.527) |
| 0x010 | AddSpreadFire | Multi-shot (5-shot, 3-shot) | bows | arrow count; the game writes 5 |
| 0x020 | AddZoomRapid | Zoom | bows | 0 (UNVERIFIED) |
| 0x040 | AddRapidFire | Quick Shot | bows | multiplier × 1000 |
| 0x080 | AddSurfMaster | Shield Surf Up (the decomp comment calls it an "unused bonus type"; Marc lists it) | shields | friction ratio × 1000 |
| 0x100 | AddGuard | Shield Guard Up | shields | +guard (int) |
| 0x80000000 | IsYellow | yellow ("★", PoweredSharp tier) variant | any | |

- Exactly one bonus bit is set, optionally with `IsYellow`. Marc's option list matches the table bit for bit: each bit with and without `0x80000000`. Marc names them Attack up, Durability up, Critical hit up, Long throw, Five-Shot Burst, AddZoomRapid [unused], Quick shot, Shield surf up and Shield guard up.
- "Five-Shot Burst" vs "Three-Shot Burst" is the bow's own trait (`Bow.ArrowNum` param), not a modifier. The modifier `AddSpreadFire` adds multi-shot to an ordinary bow (UNVERIFIED wording).
- The game's own amiibo code has a bug that writes AddLife for AddGuard; ignore it.
- Arrows have no modifier entry.
- **Removing, adding or reordering a weapon means shifting the matching `Porch*_FlagSp/ValueSp` entries too.** Otherwise bonuses move to other weapons.
- Weapon stands use the same scheme: `EquipStand{Sword,Bow,Shield}_{Slot,FlagSp,ValueSp,Life_Slot}[10]`.

### 4.5 Food (VERIFIED)

Five parallel arrays of size **60** (`NumFoodMax`). **Index = ordinal among Food-type pouch items**, which includes `Item_Roast_*`, `Item_Chilled*`, `Item_Boiled_01` and the other `RoastItem` actors, not only `Item_Cook_*`.

| Flag | Type | Content (decomp `PouchItem::CookData`) |
|---|---|---|
| `StaminaRecover[i]` | vec2f | x = **health recovered in quarter hearts** (for Hearty food: yellow quarter hearts); y = **effect duration in seconds** |
| `CookEffect0[i]` | vec2f | x = **effect id** (float), y = **effect level** |
| `CookEffect1[i]` | vec2f | x = **sell price** (rupees), y = 0 |
| `CookMaterialName0..4[i]` | string64 | the ≤5 ingredients, '' if unused |

Effect ids (`CookEffectId`):

| Id | Effect | Meaning of level (y) |
|---|---|---|
| −1 | none | 0 |
| 1 | LifeRecover | |
| 2 | LifeMaxUp (Hearty) | number of yellow quarter hearts |
| 4 | ResistHot (Chilly) | 1–3 |
| 5 | ResistCold (Spicy) | 1–3 |
| 6 | ResistElectric (Electro) | 1–3 |
| 10 | AttackUp (Mighty) | 1–3 |
| 11 | DefenseUp (Tough) | 1–3 |
| 12 | Quietness (Sneaky) | 1–3 |
| 13 | MovingSpeed (Hasty) | 1–3 |
| 14 | GutsRecover (Energizing) | 0–3000 stamina, 1000 = 1 wheel |
| 15 | ExGutsMaxUp (Enduring) | 0–15, 5 = 1 extra wheel |
| 16 | Fireproof | 1–3 |

Fixture slot 1. Food #0 = `PorchItem[130]` `Item_Cook_B_06` Meat Skewer, from 5 × `Item_Meat_06` (Raw Bird Drumstick):

- `StaminaRecover = (40, 0)`: 10 hearts, no duration.
- `CookEffect0 = (-1, 0)`.
- `CookEffect1 = (120, 0)`: 120 rupees.

Other dishes in the same slot:

| Food # | Item | StaminaRecover | CookEffect0 | Read as |
|---|---|---|---|---|
| 1 | Honeyed Apple | (20, 0) | (14, 400) | 5 hearts, +0.4 stamina wheel |
| 3 | Tireless Frog elixir | (48, 0) | (15, 5) | Enduring, +1 wheel |
| 7 | Fireproof elixir | (0, 860) | (16, 1) | Fireproof lv1 for 14:20 |

Food #36 is `Item_Roast_08` (Roasted Voltfruit): `(0, 0)/(-1, 0)/(0, 0)` and no ingredients. This confirms that roast items take a food index.

Unused entries:

- Entries 37–45 are `(-1, 0)/(0, 0)/(0, 0)`, cleared by earlier saves.
- Entries 46–59 still hold their initial value, `(-1, 0)` in all three arrays.

The game always rewrites indices 0..numFood−1 on save. The editor must **shift these arrays with the food items** when adding or removing food.

### 4.6 Armor upgrade level (VERIFIED: game data)

The upgrade tier is **encoded in the actor name**, but **not by a fixed suffix rule**. Each armor's `GeneralParamList` has `Armor.NextRankName` (next tier) and `Armor.StarNum` (1–5).

Example (Hylian Hood):

| Actor | Tier |
|---|---|
| `Armor_001_Head` | base |
| `Armor_002_Head` | ★ |
| `Armor_003_Head` | ★★ |
| `Armor_004_Head` | ★★★ |
| `Armor_015_Head` | ★★★★ |

Other sets jump around; e.g. the Vah Naboris helm goes `184 → 198 → 199 → 168 → 169`. `items.json` therefore lists only base actors and gives each upgradable armor an `upgrades` array: tiers ★1..★4 in order.

To change the upgrade level, replace the `PorchItem` name with `upgrades[level-1]` (or the base for 0). Keep `Value1` (dye), and set `IsGet_<newActor> = 1`. Fixture: `Armor_002_*` (Hylian ★) is held with `IsGet_Armor_001_*` and `IsGet_Armor_002_*` both 1.

### 4.7 Other per-item flags

- `PorchTime_<actor>` and `EquipTime_<actor>` (s32): per-actor counters.
- `IsOpenItemCategory` (bool[7]): pouch tabs unlocked (all 1 in the fixture). The game sets the matching tab when an item is added; the editor should set it too for a newly used category.
- `SortType{Weapon,Bow,Shield,Armor}Pouch` (bool): sort toggles.
- `PlayerEquipItemType` (s32): last equipped type; 0 or 2 in fixtures.

### 4.8 Example: fixture slot 1 inventory (VERIFIED)

174 items. "Value1" is raw. Equip is `PorchItem_EquipFlag`.

Full per-slot dump removed from the public repo (personal save data). Regenerate locally from `fixtures-local/` if needed.

### 4.9 `src/data/items.json`

The catalog has 681 entries, generated from the 1.6.0 game data (leoetlino/botw):

- `Actor/ActorLink/*.yml`: all actors with the `CanGetPouch` tag; profile and tags.
- `Actor/GeneralParamList/*.gparamlist.yml`: `General.Life`, `Attack.Power`, `WeaponCommon.GuardPower`, `Armor.*`, `SeriesArmor.SeriesType`.
- English names from `Message/Msg_USen.product.sarc/ActorType/*.msyt` (`<actor>_Name`).

Count per category:

| Category | Entries |
|---|---|
| food | 180 |
| material | 149 |
| weapon | 128 |
| armor (base tiers) | 108 |
| key | 37 |
| shield | 33 |
| bow | 26 |
| rune | 11 |
| arrow | 6 |
| other | 3 |

Fields beyond the requested schema:

| Field | Meaning |
|---|---|
| `weaponType` | `oneHanded` / `twoHanded` / `spear` / `bow` / `shield` |
| `guard` | shield guard power (shields have no `attack`) |
| `slot` | armor `head` / `upper` / `lower` |
| `defense` | armor base `DefenceAddLevel` |
| `dyeable` | armor has the `ArmorDye` tag, so Value1 holds the dye colour |
| `upgrades` | armor tier actors ★1..★4 (4.6) |
| `armorSet` | the game's `SeriesType` key (`Hylia`, `Zora`, `RoyalGuard`, …), not a display name |
| `pouch: false` | runes, Album, Compendium, Slate upgrade. Never stored in `PorchItem`, only as `IsGet_<actor>` (3.4) |
| `horseGear: true` | bridles and saddles. The decomp classifies `HorseReins` as KeyItem (saddles reach KeyItem through the `Important` tag), and shop flags such as `Npc_MamonoShop_GameRomHorseReins_04` exist. None appear in the fixtures |
| `questOnly: true` | `Weapon_Sword_502` One-Hit Obliterator (DLC 2 Trial; tag `NotOpenPouch`) |
| `unobtainable: true` | `Weapon_Bow_071` Bow of Light (final battle only). Included because `1/game_data_bank.sav` (editor-made) contains one |

Excluded:

- Actors without an English name: unused or debug items, `Weapon_Sword_503`.
- Arrow bundles `Obj_*Arrow*` and `_00` bundle variants. These resolve to their base actor when picked up, through `getSameGroupActorName`.
- `Obj_Photo_*`, `Obj_RemoteBomb{Ball,Cube}{,2}`, Heart Container, Stamina Vessel, `Weapon_Sword_080/081` (Master Sword states).
- `Obj_HeroSoul_*` **are** included (key).

`durability` is base `General.Life`, to be multiplied by 100 for Value1. Item names are normalised to ASCII apostrophes.

`dlc` tagging (**UNVERIFIED**, community knowledge; only the pack 2 armor is corroborated by Marc's "(v1.4)" labels and wiki search results):

- `dlc: 1`, The Master Trials: Travel Medallion, Korok Mask, Majora's Mask, Midna's Helmet, Phantom Helmet/Armor/Greaves, Tingle's Hood/Shirt/Tights. Also the Nintendo Switch Shirt, which comes from an Expansion Pass bonus chest rather than pack 1 proper.
- `dlc: 2`, The Champions' Ballad: One-Hit Obliterator, Master Cycle Zero, `Obj_DLC_HeroSoul_*` (+ abilities), `Obj_DLC_HeroSeal_*` (beast emblems), Picture of the Champions, Ravio's Hood, Zant's Helmet, Island Lobster Shirt, Phantom Ganon Skull/Armor/Greaves, Royal Guard Cap/Uniform/Boots, Ancient Bridle/Saddle.
- Divine Beast helms, Fierce Deity, Twilight Bow and similar are **amiibo** items, not DLC.

Fixture coverage (VERIFIED): all 173 distinct actors found in the pouches of all 8 fixture files are in the catalog. Upgraded armor tiers are resolved through `upgrades`. The only initial miss was `Weapon_Bow_071` (in the editor-made bank file), now included with `unobtainable`.

#### Stats and descriptions (added 2026-12-01)

`scripts/build-item-stats.mjs` adds these fields to the existing entries from the same game data (leoetlino/botw @ `f50b984`). It only adds fields. It checks that all 681 entries, their order and every earlier key/value are unchanged against `git show HEAD:src/data/items.json`, and refuses to write otherwise. Running it twice gives the same file.

| Field | Source | Meaning |
|---|---|---|
| `desc` | `Msg_USen` ActorType `<actor>_Desc` | English description. Only text nodes are kept, control nodes are dropped and newlines collapsed. 676 items (none for `Item_Cook_C_17`, Camera, Master Cycle Zero, Album, Compendium) |
| `sellPrice` | `Item.SellingPrice` | Rupees per item. Left out when the actor has the `CannotSell` tag or the price is 0. Armor shows the base tier's price |
| `element` | `Rod.MagicName` (Fire/Ice/ThunderRod*) or the weapon's `ChemicalUser` file (`metal_fire`, `IceMagicWeapon`, `electric_sword` shapes) | `fire` / `ice` / `electric`. Wooden weapons also have a burnable shape named `fire`; that does not count |
| `multishot` | `Bow.LeadShotNum` when `Bow.IsLeadShot` | Arrows fired in a spread (Lynel bows, Great Eagle, Forest Dweller's: 3). Falcon / Boko / Lizal bows have a count but `IsLeadShot: false`; the count only applies to enemies |
| `rapidFire` | `Bow.RapidFireNum` when `Bow.IsRapidFire` | Arrows fired side by side (Duplex Bow: 2) |
| `zoom` | `Bow.IsLongRange` | Golden Bow, Phrenic Bow |
| `defenseByTier` | `Armor.DefenceAddLevel` of the base actor and each `upgrades` actor | e.g. Hylian Hood `[3, 5, 8, 12, 20]`. `defenseByTier[0] === defense` |
| `effect` | `ArmorEffect.EffectType`, named via `StaticMsg/SpecialStatus.msyt` | Names as the game shows them (`Cold Resistance`, `Swim Speed Up`, `Guardian Resist Up`…). Compound types (`SwimSpeedAndResistAncient`) list every part that has a status name. `ResistHotAndWakeWind` (Island Lobster Shirt) and `ClimbSpeedAndBeamPowerUp` (Ravio's Hood) have a second part with no status name; only the first part is listed. Every upgrade tier has its base's EffectType. Unknown types make the script fail |
| `hp` | `CureItem.HitPointRecover` | Hearts restored when eaten, in quarter hearts (Apple 2 = ½ heart), the same unit as cooked food's `recover` |
| `cookEffect` | `CureItem.EffectType`, named via `StaticMsg/CookEffect.msyt` `<key>_Name` | Dish prefix: `Hearty`, `Mighty`, `Chilly` (heat resistance), `Spicy` (cold resistance), `Electro`, `Hasty`, `Sneaky`, `Tough`, `Fireproof`, `Energizing`, `Enduring` |
| `cookPotency` | `CureItem.EffectLevel` | Potency of one ingredient. For Hearty it is the extra hearts in quarter hearts (Hearty Durian 16 = +4 hearts) |

Not derived: **armor set bonuses**. `SeriesArmor.EnableCompBonus` is set per tier actor (true from ★2 on most upgradable sets, and on the base actor of some non-upgradable sets), but which bonus a series grants lives in game code, not in the data. The UI lists the other pieces with the same `armorSet` instead, only when the series has at most one piece per body slot (`Ancient` also holds the four Divine Beast helms).

#### Item icons

`scripts/build-icons.mjs` slices Marc Robledo's savegame-editors sprite sheets (`zelda-botw/assets/*.png`, commit `ecc3d03`, 64×64 cells, 16 per row) into `public/items/<actor>.webp` and writes the sorted list of actors with a picture to `src/data/item-icons.json`. The cell lists in `zelda-botw.icons.js` are parsed as data, never executed. The actor-to-cell rules are a port of `BOTW_Icons._getItemIcon` without dye cells, plus a fix for Bozai's Snow Boots (`Armor_140_Lower` → cell `141`; Marc's code compares the wrong capture group). Armor tiers use the base piece's picture.

Coverage: 662 of 681 catalog items (662 of 667 pouch items): every weapon, bow, arrow, shield, armor base, material and food. No picture: the 11 rune entries (including amiibo and Master Cycle Zero), Album, Hyrule Compendium, Sheikah Slate (`Obj_SheikPadLv2`), Spirit Orb and the four Divine Beast emblems. The UI shows a neutral glyph for these. Ceremonial Trident and Lightscale Trident share one picture, as they do in the game.

---

## 5. `caption.sav`, slots, timestamps

### 5.1 Layout (VERIFIED)

Same header, entries and footer as `game_data.sav`. 14 flags (189 entries), 1,528 bytes:

| Flag | Type | Meaning | Fixture |
|---|---|---|---|
| `LastSaveTime_Lower` | s32 | **Local wall-clock time encoded like Unix seconds**, low 32 bits (NOT UTC: the value equals the file's *local* mtime) | `0x6B0BED99` = 09:17:13 on the player's clock (slot 1, file mtime 09:17 local in UTC+7) |
| `LastSaveTime_Upper` | s32 | high 32 bits | 0 |
| `IsSaveByAuto` | bool | **1 = autosave, 0 = manual save** | slot 1 = 0, slots 0/2/3/4/5 = 1 |
| `SaveLocationName` | string256 | location key of the save spot (see 5.2) | `Goron`, `RemainsFire` |
| `SaveDistrictName` | string256 | region key | `MapArea_EldinCanyon`, `MapArea_CentralHyrule` |
| `GameClear` | bool | Calamity Ganon defeated (star on the save) | 0 |
| `AoC_HardMode_Enabled` | bool | Master Mode save | 0 |
| `CaptionPictSize` | s32 | byte length of the JPEG inside `caption.jpg` | 6826 (slot 0) = JPEG EOI offset + 2 |
| `AlbumPictureIndex` | s32[48] | album photos referenced by this save; −1 = none | 0..34, then −1 |
| `SeakSensorPictureIndex` | s32[3] | Sensor+ targets set from photos | −1 × 3 |
| `IsGet_Obj_AmiiboItem` | bool | amiibo rune | 1 |
| `FamouseValue` | s32 | | 0 |
| `IsChangedByDebug`, `IsLogicalDelete` | bool | | 0 |

- `caption.jpg` is padded to 10,240 bytes. Use `CaptionPictSize` (or the EOI marker) to know where the image ends. VERIFIED: all 6 slots match the EOI offset.
- **A real-world timestamp exists in the save** (VERIFIED): `(Upper << 32) | Lower`. Decode it as Unix seconds, then read the *UTC* date fields as *local* wall-clock fields (`wallClockToEpoch` in `src/lib/save/slot.ts`). Treating it as true UTC puts saves hours in the future/past.
  - All 6 fixture values fall on 2026-11-29 between 08:55:56 and 09:17:13.
  - Their play-time deltas match: slot 0 → 2 is 239 s of wall time and 238 s of `PlayReport_PlayTime`.
  - The fixture copies all carry the same mtime (copied together), so mtime is useless here. Use `LastSaveTime` for "newest first" and relative time, and keep mtime only for the "changed since load" safety check.
  - UNVERIFIED that a real Switch writes Unix UTC too. It is the obvious reading of `nn::time::PosixTime`, but we only have port saves.
- Location names are also stored per album photo in game_data (`AlbumSaveLocationName[432]`, `AlbumSaveDistrictName[432]`, `AlbumPictureActorName`, `AlbumPictureSize`).

### 5.2 Location key → English name

`src/data/location-names.json` holds 704 keys from the game's `StaticMsg/LocationMarker.msyt`:

- every map location key, e.g. `Goron` → "Goron City" and `RemainsFire` → "Divine Beast Vah Rudania";
- 23 `MapArea_*` region keys, e.g. `MapArea_CentralHyrule` → "Hyrule Field" and `MapArea_EldinCanyon` → "Eldin Canyon";
- the 120 base shrine keys `Dungeon000`..`Dungeon119`;
- `FinalTrial` and `HyruleCastle`.

DLC shrine names (`Dungeon120`+) are not in that file. Fall back to the raw key. The caption fields seen (`Goron`, `RemainsFire`, `MapArea_CentralHyrule`, `MapArea_EldinCanyon`) all resolve. VERIFIED.

### 5.3 Which slot is manual? (VERIFIED: do not hard-code)

- zeldamods: normal mode has 6 states, 1 manual and 5 autosaves.
- In the fixtures the manual save is folder **1**. The autosaves (0, 2, 3, 4, 5) carry timestamps 08:55:56, 08:59:55, 09:01:31, 09:12:05 and 09:17:11, i.e. they rotate through the other folders.
- Nothing proves the manual save is always folder 1. **Read `IsSaveByAuto` from each slot's `caption.sav`** and never infer from the folder number.
- The picker's "Divine Beasts done" and "hearts" fields need `game_data.sav`. "Ganon defeated", the location and the timestamp come from `caption.sav`.

---

## 6. Save folder locations ("Where do you play?")

The save root always contains `0`..`5` (+ possibly Master Mode folders), `option.sav`, `album/`, `pict_book/`, `tracker/` (Hero's Path `trackblockNN.sav`, no standard header). Each slot folder holds `caption.jpg`, `caption.sav` and `game_data.sav`.

| Player | Path | Status |
|---|---|---|
| nxnative (macOS) | `~/Library/Application Support/nxnative/01007EF00011E000/save` | VERIFIED on this machine: contains `0`–`5`, `album`, `option.sav`, `pict_book`, `tracker`. `save/` is the **committed** save the port mounts; `save.work/` is cloned from it (`clonefile`) at the start of each save transaction and swapped in on commit (nxnative engine docs, `docs/reference/services.md`). So edit `save/` only. `save-backups/<date> start/` are launch-time copies |
| MacNativeGames (macOS) | `~/Library/Application Support/MacNativeGames/BotW/profile/save/<32-hex user id>/` | **UNVERIFIED (docs only)**: no BotW save exists on this machine yet. Port docs (`docs/users.md`): "The game's save area is the folder named after that id: `<profile>/save/<32 hex digits>`". Users are listed in `<profile>/users.txt` (`*` marks the next-launch user, then 32 hex, TAB, name), up to 8 users, first one "Local". The launcher keeps the last five copies of `<profile>/save` under `MacNativeGames/BotW/backups/<stamp>`. Expect the same slot layout inside the user folder |
| Ryujinx | macOS `~/Library/Application Support/Ryujinx/bis/user/save/<16-hex index>/0/`; Windows `%APPDATA%\Ryujinx\bis\user\save\<index>\0\`; Linux `~/.config/Ryujinx/bis/user/save/<index>/0/`; portable installs use `<ryujinx dir>/portable/` instead of the user config dir | Folder scheme VERIFIED on this machine (Ryujinx macOS: `0000000000000001…`, each with `0/`, `1/`, `ExtraData0`, `ExtraData1`). The index is allocated per game, so it differs per install. **Finding it:** in Ryujinx, right-click the game → "Open User Save Directory" (UNVERIFIED wording). Automatically: `ExtraData0` starts with the **title ID as u64 LE**. VERIFIED against other titles' IDs in a local Ryujinx install. Look for `0x01007EF00011E000` (bytes `00 E0 11 00 F0 7E 00 01`). Edit `0/`, the committed copy; `1/` is Ryujinx's working copy (UNVERIFIED semantics) |
| yuzu / suyu / sudachi / citron / eden | `<data dir>/nand/user/save/0000000000000000/<32-hex user id>/01007EF00011E000/` | UNVERIFIED (community). Data dirs: yuzu Windows `%APPDATA%\yuzu`, Linux `~/.local/share/yuzu`, macOS `~/Library/Application Support/yuzu`; forks use their own folder name (`suyu`, `sudachi`, `citron`, `eden`). In each: right-click the game → "Open Save Data Location". The user id folder is the profile UUID in hex |
| Real Switch via JKSV | `sdmc:/JKSV/<game title>/<backup name>/` holds the save root contents | UNVERIFIED. The title folder is the game name with illegal characters stripped, e.g. `The Legend of Zelda  Breath of the Wild`. A custom root can be set with `sdmc:/switch/jksv_dir.txt`. Backups can also be ZIPs if that option is on |
| Real Switch via Checkpoint | `sdmc:/switch/Checkpoint/saves/0x01007EF00011E000 <title>/<backup name>/` | UNVERIFIED (community) |

On real hardware the edited files must be restored with the same tool. The app should say: "Copy the edited folder back into the same backup folder, then Restore in JKSV/Checkpoint."

---

## 7. Editing-safety checklist

1. Accept header 0x4730 + 1,027,248 bytes (+ footer `0xFFFFFFFF`) for editing. Anything else known is read-only. Unknown headers and BE (Wii U) files are rejected.
2. Never change file size or entry order. Write values only at existing offsets.
3. Strings: write all N bytes, NUL-terminated, max N−1 bytes of UTF-8.
4. Pouch: keep slots packed with no gaps, keep category order, and clear trailing slots to `''/0/0`.
5. Shift `Porch{Sword,Bow,Shield}_{FlagSp,ValueSp}` (by nth weapon of that type) and `CookEffect0/1`, `StaminaRecover`, `CookMaterialName0–4` (by nth food item) together with the items.
6. Respect caps: 20/14/6/20/100/160/60/40 per category, and the `*PorchStockNum` slot counts for weapons, bows and shields. Counts ≤ 999. Weapon value ≥ 100 (≥ 1 durability).
7. Adding an item: set `IsGet_<actor>=1` and `IsOpenItemCategory[cat]=1`.
8. Hearts/stamina: keep `CurrentHart ≤ MaxHartValue`, set `StaminaCurrentMax` with `StaminaMax`.
9. Leave the 4 unknown 1.8/1.9 flags and all `option.sav` contents untouched. The editor never needs to write `caption.sav`. UNVERIFIED whether the game cross-checks it against `game_data.sav`.

---

## Sources

| Source | Used for | License |
|---|---|---|
| leoetlino/botw, https://github.com/leoetlino/botw (commit f50b984, game version 1.6.0, AoC 3.0) | flag names, types, ranges, array sizes (`GameData/Flag/*.yml`); actor tags, params and English names | No license file. Dump of Nintendo game data; facts only, no files copied |
| zeldaret/botw decomp, https://github.com/zeldaret/botw | inventory load/save logic, weapon modifier bits, cook data, time divisions | No license file in repo (decompilation); behaviour only, no code copied |
| Marc Robledo, savegame-editors, https://github.com/marcrobledo/savegame-editors (`zelda-botw/zelda-botw.js`, `zelda-botw.data.js`) | version/size/header table, Wii U detection, dye colours, modifier list, grid formula, horse gear | MIT (© 2017–2023 Marc Robledo). Facts and tables only, credited; no code copied |
| ZeldaMods wiki, https://zeldamods.org/wiki/Save_Files | header meaning, version list, slot counts, endianness, folder roles | Wiki text (CC BY-SA per site footer, UNVERIFIED) |
| MacNativeGames docs, local `NX2Apple/upstreams/macnativegames/docs/users.md` | MacNativeGames save path and users | repo `LICENSE` (not checked) |
| Zelda Dungeon / Zelda Wiki search results (EX quests, Champions' Ballad armor, amiibo helms) | DLC tagging | reference only |
