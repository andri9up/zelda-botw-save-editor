import { CATEGORIES, getTargets, noSaveTargets, type CategoryId, type CategoryInfo, type FlagReader, type Target } from '../save/completion'

/** Categories shown on the map: everything with places (the Compendium has no positions). */
export const MAP_CATEGORIES: CategoryInfo[] = CATEGORIES.filter((c) => c.id !== 'compendium')
export const MAP_CATEGORY_IDS = MAP_CATEGORIES.map((c) => c.id)

/** Every map target with done = false: the catalogue used without a save. */
let catalogue: Target[] | null = null
export function allMapTargets(): Target[] {
  return (catalogue ??= MAP_CATEGORIES.flatMap((c) => noSaveTargets(c.id)))
}

let byId: Map<string, Target> | null = null
export function findMapTarget(id: string): Target | undefined {
  return (byId ??= new Map(allMapTargets().map((t) => [t.id, t]))).get(id)
}

/** Ids a player can tick by hand (Lynels have no per-instance flag and index-based ids). */
export function trackableIds(): Set<string> {
  return new Set(allMapTargets().filter((t) => !t.untracked).map((t) => t.id))
}

/** Targets with done states read from a save. */
export function targetsFromSave(gd: FlagReader): Target[] {
  return MAP_CATEGORIES.flatMap((c) => getTargets(gd, c.id))
}

/** Targets with done states from hand-ticked ids. */
export function targetsFromManual(done: ReadonlySet<string>): Target[] {
  return allMapTargets().map((t) => (t.untracked || !done.has(t.id) ? t : { ...t, done: true }))
}

export const isCategory = (id: string): id is CategoryId => MAP_CATEGORY_IDS.includes(id as CategoryId)
