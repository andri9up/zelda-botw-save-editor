import { useState } from 'react'
import { GameData } from '../../lib/save/gamedata'
import type { TabProps } from '../types'

/** Test wrapper whose `edit` mirrors session.tsx: clone, apply, skip no-ops, re-render with the new save. */
export function makeHarness(initial: GameData) {
  const state = { gd: initial, labels: [] as string[], toasts: [] as string[] }
  function Harness({ Tab }: { Tab: (p: TabProps) => React.ReactNode }) {
    const [gd, setGd] = useState(initial)
    const edit: TabProps['edit'] = (label, fn) => {
      const next = state.gd.clone()
      fn(next)
      if (next.equals(state.gd)) return false
      state.gd = next
      state.labels.push(label)
      setGd(next)
      return true
    }
    const toast: TabProps['toast'] = (t) => void state.toasts.push(String(t))
    return <Tab gd={gd} edit={edit} toast={toast} slot={{} as TabProps['slot']} />
  }
  return { state, Harness }
}
