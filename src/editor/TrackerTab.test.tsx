// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GameData } from '../lib/save/gamedata'
import { getTargets, progress } from '../lib/save/completion'
import { stampBudget } from '../lib/save/stamps'
import { readPouch } from '../lib/save/inventory'
import { hasFixtures, readFixture } from '../test/fixtures'
import { TrackerTab } from './TrackerTab'
import { makeHarness } from './tracker/harness'

afterEach(cleanup)

describe.skipIf(!hasFixtures)('TrackerTab (slot 1)', () => {
  const load = () => GameData.parse(readFixture('1/game_data.sav'))

  it('shows real totals per category', () => {
    const { Harness } = makeHarness(load())
    render(<Harness Tab={TrackerTab} />)
    const summary = screen.getByLabelText('Summary')
    expect(summary).toHaveTextContent('Korok Seeds 14/900')
    expect(summary).toHaveTextContent('Shrines 30/120')
    expect(summary).toHaveTextContent('Towers 8/15')
    expect(screen.getByRole('button', { name: 'Shrines: 30 of 120 done, 16 DLC entries listed but not counted. Open list' })).toHaveTextContent('DLC · 16 listed, not counted')
  })

  it('marks one Korok done after confirming and updates progress', async () => {
    const user = userEvent.setup()
    const { state, Harness } = makeHarness(load())
    render(<Harness Tab={TrackerTab} />)
    await user.click(screen.getByRole('button', { name: /^Korok Seeds: 14 of 900/ }))
    expect(screen.getByText(/886 items shown · missing ones nearest to where you saved first/)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(200)

    const first = screen.getAllByRole('button', { name: /^Mark (?!all ).* as done$/ })[0]
    await user.click(first)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/This is a cheat/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Adds the same number of Korok Seeds/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Mark 1 Korok as done' }))

    expect(progress(getTargets(state.gd, 'koroks')).done).toBe(15)
    expect(state.labels).toEqual(['Marked 1 Korok as done'])
    expect(screen.getByText('15 / 900 done')).toBeInTheDocument()
  })

  it('bulk-marks all shown shrines in a region', async () => {
    const user = userEvent.setup()
    const gd = load()
    const orbs = readPouch(gd).items.find((i) => i.actor === 'Obj_DungeonClearSeal')?.value ?? 0
    const { state, Harness } = makeHarness(gd)
    render(<Harness Tab={TrackerTab} />)
    await user.click(screen.getByRole('button', { name: /^Shrines:/ }))
    await user.selectOptions(screen.getByLabelText('Region'), 'Hateno')
    const bulk = screen.getByRole('button', { name: /^Mark all \d+ shown as done$/ })
    const n = Number(bulk.textContent!.match(/\d+/)![0])
    expect(n).toBeGreaterThan(0)
    await user.click(bulk)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Mark \d+ shrines? as done$/ }))
    expect(state.labels[0]).toBe(`Marked ${n} ${n === 1 ? 'shrine' : 'shrines'} in Hateno as done`)
    expect(readPouch(state.gd).items.find((i) => i.actor === 'Obj_DungeonClearSeal')?.value ?? 0).toBeGreaterThan(orbs)
  })

  it('filters by search and status, and pages long lists', async () => {
    const user = userEvent.setup()
    const { Harness } = makeHarness(load())
    render(<Harness Tab={TrackerTab} />)
    await user.click(screen.getByRole('button', { name: /^Korok Seeds:/ }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByText(/^14 items shown/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'All' }))
    await user.click(screen.getByRole('button', { name: /^Show 200 more/ }))
    expect(screen.getAllByRole('listitem')).toHaveLength(400)
  })

  it('shows guide-only note and untracked Lynels', async () => {
    const user = userEvent.setup()
    const { Harness } = makeHarness(load())
    render(<Harness Tab={TrackerTab} />)
    await user.click(screen.getByRole('button', { name: /^Side Quests:/ }))
    expect(screen.getByText('Quests change many story flags; finish them in game.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark all/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'All categories' }))
    await user.click(screen.getByRole('button', { name: /^Hinox, Talus & Molduga:/ }))
    await user.click(screen.getByRole('button', { name: 'All' }))
    expect(screen.getAllByText('Not tracked').length).toBeGreaterThan(0)
  })

  it('stamps missing Koroks from the shortcut', async () => {
    const user = userEvent.setup()
    const { state, Harness } = makeHarness(load())
    render(<Harness Tab={TrackerTab} />)
    await user.click(screen.getByRole('button', { name: /^Korok Seeds:/ }))
    await user.selectOptions(screen.getByLabelText('Region'), 'Eldin')
    await user.click(screen.getByRole('button', { name: 'Stamp these on my map' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Place 42 stamps' }))
    expect(stampBudget(state.gd).stamps).toBe(86)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
