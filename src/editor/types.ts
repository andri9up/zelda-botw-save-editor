import type { GameData } from '../lib/save/gamedata'
import type { LoadedSlot } from '../state/session'

/** Every editor tab gets the current save and an `edit` function that records undo history. */
export interface TabProps {
  gd: GameData
  /** Runs `fn` on a copy of the save; returns false (and shows an error toast) if it threw. */
  edit: (label: string, fn: (gd: GameData) => void) => boolean
  slot: LoadedSlot
  /** Shows a short message at the bottom right. */
  toast: (text: React.ReactNode, kind?: 'info' | 'error') => void
}
