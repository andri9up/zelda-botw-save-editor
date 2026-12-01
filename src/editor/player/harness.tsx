import { useState, type ComponentType } from 'react'
import type { GameData } from '../../lib/save/gamedata'
import type { LoadedSlot } from '../../state/session'
import type { TabProps } from '../types'

/** Test-only host that mimics the session's `edit`: clone, apply, skip no-ops, re-render. */
export interface EditLog {
  gd: GameData
  labels: string[]
}

export function TabHarness({ Tab, initial, log, slot }: { Tab: ComponentType<TabProps>; initial: GameData; log: EditLog; slot?: Partial<LoadedSlot> }) {
  const [gd, setGd] = useState(initial)
  const edit: TabProps['edit'] = (label, fn) => {
    const next = log.gd.clone()
    fn(next)
    if (next.equals(log.gd)) return false
    log.gd = next
    log.labels.push(label)
    setGd(next)
    return true
  }
  return <Tab gd={gd} edit={edit} slot={(slot ?? {}) as LoadedSlot} toast={() => {}} />
}
