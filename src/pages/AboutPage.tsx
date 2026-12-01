export function AboutPage() {
  return (
    <div className="page page-narrow stack-l">
      <section className="stack">
        <h1>About</h1>
        <p className="muted" style={{ fontSize: 16 }}>
          A free save editor and 100% completion helper for The Legend of Zelda: Breath of the Wild (Nintendo Switch saves, including the native Mac ports and
          Switch emulators).
        </p>
      </section>

      <section className="card stack">
        <h3>Your files stay on your computer</h3>
        <p className="muted">
          This page is a static website. Save files are read and changed by your browser only. Nothing is uploaded, there are no accounts and no analytics. The
          only things remembered are your choice in "Find my save folder" and the items you tick by hand on the Map, both stored in this browser.
        </p>
      </section>

      <section className="card stack">
        <h3>Be safe</h3>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>Close the game before you put an edited save back.</li>
          <li>Keep the backup zip the editor downloads before your first save. "Restore backup" puts it back.</li>
          <li>"Mark as done" is a cheat: it changes the same flags the game changes, but only for Koroks, shrines, locations, bosses and the Compendium.</li>
          <li>Tested on game version 1.8/1.9 saves. Older Switch versions open with a warning.</li>
        </ul>
      </section>

      <section className="card stack">
        <h3>Credits and data sources</h3>
        <p className="muted">Game facts (flag names, item names, positions) were gathered from these community projects, with thanks:</p>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            <a href="https://github.com/leoetlino/botw" target="_blank" rel="noreferrer">
              leoetlino/botw
            </a>{' '}
            — game data reference (flags, items, item stats and descriptions, map markers, text)
          </li>
          <li>
            <a href="https://github.com/zeldaret/botw" target="_blank" rel="noreferrer">
              zeldaret/botw
            </a>{' '}
            — decompilation, used to understand inventory rules
          </li>
          <li>
            <a href="https://github.com/zeldamods/radar" target="_blank" rel="noreferrer">
              zeldamods radar / objmap
            </a>{' '}
            — object positions and Korok puzzle types
          </li>
          <li>
            <a href="https://github.com/MrCheeze/botw-tools" target="_blank" rel="noreferrer">
              MrCheeze/botw-tools
            </a>{' '}
            — Compendium order
          </li>
          <li>
            <a href="https://github.com/marcrobledo/savegame-editors" target="_blank" rel="noreferrer">
              Marc Robledo's savegame editors
            </a>{' '}
            (MIT) — version table, cross-checks, and the item icons (via Marc Robledo's savegame-editors sprite sheets)
          </li>
          <li>
            <a href="https://zeldamods.org/wiki/Save_Files" target="_blank" rel="noreferrer">
              ZeldaMods wiki
            </a>{' '}
            — save file documentation
          </li>
          <li>
            <a href="https://objmap.zeldamods.org" target="_blank" rel="noreferrer">
              objmap.zeldamods.org
            </a>{' '}
            — the map pictures on the Map page (its tile set; no objmap code is used)
          </li>
          <li>
            <a href="https://leafletjs.com" target="_blank" rel="noreferrer">
              Leaflet
            </a>{' '}
            and Leaflet.markercluster (BSD-2-Clause, MIT) — the map viewer
          </li>
        </ul>
        <p className="faint small">
          Item icons are Nintendo's artwork from the game, via Marc Robledo's savegame-editors. The map pictures are the game's map, via the
          objmap.zeldamods.org tile set. Neither is covered by this project's MIT license. Save thumbnails you see come from your own save files.
        </p>
      </section>

      <section className="card stack">
        <h3>Legal</h3>
        <p className="muted">
          Unofficial fan-made tool, not affiliated with, endorsed or sponsored by Nintendo. The Legend of Zelda and Breath of the Wild are trademarks of Nintendo.
          Provided as-is under the MIT license, without warranty. Always keep backups.
        </p>
        <p className="muted">
          Source code:{' '}
          <a href="https://github.com/andri9up/zelda-botw-save-editor" target="_blank" rel="noreferrer">
            github.com/andri9up/zelda-botw-save-editor
          </a>
        </p>
      </section>
    </div>
  )
}
