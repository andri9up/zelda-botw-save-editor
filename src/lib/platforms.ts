import type { ShellKind } from './fs/export'

/** "Where do you play?" guide data. `pickPath` is the folder we ask the player to open. */

export interface PlatformVariant {
  os: 'macOS' | 'Windows' | 'Linux' | 'SD card'
  shell: ShellKind | null
  pickPath: string
  /** Steps to open the folder in the browser's folder picker. */
  steps: string[]
}

export interface Platform {
  id: string
  name: string
  tagline: string
  variants: PlatformVariant[]
  notes?: string[]
  /** Can we write a one-line "put it back" command (exact path known)? */
  exactPath: boolean
}

const CONFIRM = 'If the browser asks "Upload files to this site?", click Upload. Nothing is sent anywhere; the page reads the files on your computer.'

const MAC_STEPS = (_path: string) => [
  'Click Copy next to the path above.',
  'Click "Open save folder". In the window that opens, press ⌘ ⇧ G (Command + Shift + G).',
  'Paste the path (⌘ V) and press Return. The Library folder is hidden in Finder, which is why you paste it.',
  'Click Upload (or Select).',
  CONFIRM,
]

const WIN_STEPS = [
  'Click Copy next to the path above.',
  'Click "Open save folder". In the window that opens, click the address bar at the top.',
  'Paste the path (Ctrl + V), press Enter, then click Upload (or Select Folder).',
  CONFIRM,
]

const LINUX_STEPS = [
  'Click Copy next to the path above.',
  'Click "Open save folder". In the window that opens, press Ctrl + L.',
  'Paste the path, press Enter, then click Upload (or Select).',
  CONFIRM,
]

export const PLATFORMS: Platform[] = [
  {
    id: 'nxnative',
    name: 'nxnative',
    tagline: 'Native Mac port (NX2Apple)',
    exactPath: true,
    variants: [
      {
        os: 'macOS',
        shell: 'mac',
        pickPath: '~/Library/Application Support/nxnative/01007EF00011E000/save',
        steps: MAC_STEPS('Library'),
      },
    ],
    notes: ['Open the folder named "save". Ignore "save.work" and "save-backups" next to it; those are the port’s own copies.'],
  },
  {
    id: 'macnativegames',
    name: 'MacNativeGames',
    tagline: 'Native Mac port (Breath of the Wild.app)',
    exactPath: true,
    variants: [
      {
        os: 'macOS',
        shell: 'mac',
        pickPath: '~/Library/Application Support/MacNativeGames/BotW/profile/save',
        steps: MAC_STEPS('Library'),
      },
    ],
    notes: [
      'Each player profile has its own folder inside "save", named with 32 letters and digits. Opening "save" finds all of them.',
      'Play once and save in the game first. The folder only appears after your first save.',
    ],
  },
  {
    id: 'ryujinx',
    name: 'Ryujinx',
    tagline: 'Switch emulator',
    exactPath: true,
    variants: [
      { os: 'macOS', shell: 'mac', pickPath: '~/Library/Application Support/Ryujinx/bis/user/save', steps: MAC_STEPS('Library') },
      { os: 'Windows', shell: 'windows', pickPath: '%APPDATA%\\Ryujinx\\bis\\user\\save', steps: WIN_STEPS },
      { os: 'Linux', shell: 'linux', pickPath: '~/.config/Ryujinx/bis/user/save', steps: LINUX_STEPS },
    ],
    notes: [
      'This folder holds saves for all your games. The editor finds Breath of the Wild by itself.',
      'Portable installs keep saves in the "portable" folder next to Ryujinx instead.',
    ],
  },
  {
    id: 'yuzu',
    name: 'yuzu, suyu, sudachi, citron, eden',
    tagline: 'Switch emulators (yuzu family)',
    exactPath: false,
    variants: [
      { os: 'Windows', shell: 'windows', pickPath: '%APPDATA%\\yuzu\\nand\\user\\save\\0000000000000000', steps: WIN_STEPS },
      { os: 'Linux', shell: 'linux', pickPath: '~/.local/share/yuzu/nand/user/save/0000000000000000', steps: LINUX_STEPS },
      { os: 'macOS', shell: 'mac', pickPath: '~/Library/Application Support/yuzu/nand/user/save/0000000000000000', steps: MAC_STEPS('Library') },
    ],
    notes: [
      'Forks use their own folder name instead of "yuzu" (for example "suyu" or "citron").',
      'Easiest: in the emulator, right-click Breath of the Wild > Open Save Data Location, then open that folder here.',
    ],
  },
  {
    id: 'switch',
    name: 'Nintendo Switch (JKSV / Checkpoint)',
    tagline: 'Real console, homebrew save manager',
    exactPath: false,
    variants: [
      {
        os: 'SD card',
        shell: null,
        pickPath: 'JKSV/The Legend of Zelda  Breath of the Wild/<your backup>',
        steps: [
          'Back up the save in JKSV or Checkpoint on your Switch.',
          'Put the SD card in your computer (or copy the backup folder over).',
          'Open the backup folder here. Checkpoint backups are in switch/Checkpoint/saves/0x01007EF00011E000 …',
          'After editing, copy the file back into the same backup folder and use Restore in JKSV / Checkpoint.',
        ],
      },
    ],
  },
]

export function platformById(id: string | null | undefined): Platform | undefined {
  return PLATFORMS.find((p) => p.id === id)
}

/**
 * Builds the absolute save-root path from the folder the player was told to open and what they
 * actually picked. Returns null when we can't tell.
 */
export function resolveSaveRoot(pickPath: string, pickedName: string, rootDir: string): string | null {
  const sep = pickPath.includes('\\') ? '\\' : '/'
  const segs = pickPath.split(/[\\/]/)
  const at = segs.lastIndexOf(pickedName)
  if (at === -1 || !pickedName) return null
  const base = segs.slice(0, at + 1).join(sep)
  const rest = rootDir.split('/').slice(1).join(sep)
  return rest ? `${base}${sep}${rest}` : base
}

export function detectOs(): PlatformVariant['os'] {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  if (/Windows/i.test(ua)) return 'Windows'
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS'
  return 'Linux'
}
