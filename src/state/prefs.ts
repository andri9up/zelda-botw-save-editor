import { useCallback, useState } from 'react'

/** Small persisted preferences (localStorage). Nothing here ever leaves the browser. */
export interface Prefs {
  platform: string | null
  os: string | null
  guideSeen: boolean
  /** Full path of the save folder, typed or confirmed by the player, per platform id. */
  customRoot: Record<string, string>
}

const KEY = 'botw-editor-prefs-v1'
const DEFAULTS: Prefs = { platform: null, os: null, guideSeen: false, customRoot: {} }

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(read)
  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        /* private mode: keep in memory */
      }
      return next
    })
  }, [])
  return [prefs, update] as const
}
