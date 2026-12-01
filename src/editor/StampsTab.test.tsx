// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GameData } from '../lib/save/gamedata'
import { getTargets, markDone, finishedStamped, editorStamps } from '../lib/save/completion'
import { readIcons, stampBudget } from '../lib/save/stamps'
import { hasFixtures, readFixture } from '../test/fixtures'
import { StampsTab } from './StampsTab'
import { makeHarness } from './tracker/harness'
import { applyStampPlan, removableFinished } from './tracker/plan'
import { stampTargets } from '../lib/save/completion'

afterEach(cleanup)

describe.skipIf(!hasFixtures)('StampsTab (slot 1)', () => {
  const load = () => GameData.parse(readFixture('1/game_data.sav'))

  it('shows the budget and places Korok stamps in one region, nearest first', async () => {
    const user = userEvent.setup()
    const { state, Harness } = makeHarness(load())
    render(<Harness Tab={StampsTab} />)
    expect(screen.getByLabelText('Stamp budget')).toHaveTextContent('44 stamps used · 56 free (the game shows up to 100) · 4 pins')

    await user.click(screen.getByRole('button', { name: /^Eldin · 42 missing$/ }))
    expect(screen.getByText(/Will place/)).toHaveTextContent('Will place 42 stamps (leaf icon) nearest to where you saved.')
    await user.click(screen.getByRole('button', { name: 'Place 42 stamps' }))

    expect(stampBudget(state.gd).stamps).toBe(44 + 42)
    expect(state.labels).toEqual(['Stamped 42 missing Koroks in Eldin'])
    expect(state.toasts[0]).toBe('Placed 42 stamps. Save your changes, then open the map in game.')
    expect(screen.getByRole('heading', { name: /Stamps placed by this editor: 42/ })).toBeInTheDocument()
    // nothing left to place there now
    expect(screen.getByRole('button', { name: 'Place stamps' })).toBeDisabled()
  })

  it('limits to the free budget and says how many fit', async () => {
    const user = userEvent.setup()
    const { state, Harness } = makeHarness(load())
    render(<Harness Tab={StampsTab} />)
    await user.click(screen.getByRole('button', { name: /^All regions · \d+ missing$/ }))
    expect(screen.getByText(/need a stamp but only 56 stamps are free/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Place 56 stamps' }))
    expect(stampBudget(state.gd)).toMatchObject({ stamps: 100, free: 0 })
    expect(screen.getByText(/No free stamps/)).toBeInTheDocument()
  })

  it('cleans up stamps on finished places', async () => {
    const user = userEvent.setup()
    const gd = load()
    applyStampPlan(gd, 'koroks', 'Eldin')
    const stampedIds = new Set(editorStamps(gd).map((t) => t.id))
    markDone(gd, getTargets(gd, 'koroks').filter((t) => stampedIds.has(t.id)).slice(0, 3))
    expect(finishedStamped(gd)).toHaveLength(3)
    const before = readIcons(gd).length

    const { state, Harness } = makeHarness(GameData.parse(gd.bytes))
    render(<Harness Tab={StampsTab} />)
    const card = screen.getByRole('region', { name: '3 stamped places are done now' })
    expect(within(card).getByText('3 Koroks in Eldin')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: 'Remove those stamps' }))
    expect(readIcons(state.gd).length).toBe(before - 3)
    expect(state.labels).toEqual(['Removed 3 stamps on finished places'])
    expect(screen.queryByRole('region', { name: /done now/ })).toBeNull()
  })

  it('refills freed space from the same category and region only', async () => {
    const user = userEvent.setup()
    const gd = load()
    // Fill the whole budget: 42 Eldin Koroks + the 14 Hateno Koroks nearest to the middle of Hateno.
    expect(applyStampPlan(gd, 'koroks', 'Eldin')).toBe(42)
    expect(applyStampPlan(gd, 'koroks', 'Hateno')).toBe(14)
    expect(stampBudget(gd)).toMatchObject({ stamps: 100, free: 0 })
    const hateno = editorStamps(gd).filter((t) => t.region === 'Hateno')
    markDone(gd, hateno.slice(0, 2))

    const { state, Harness } = makeHarness(GameData.parse(gd.bytes))
    render(<Harness Tab={StampsTab} />)
    await user.click(screen.getByRole('button', { name: 'Remove them and stamp the next missing ones' }))
    expect(state.labels).toEqual(['Replaced 2 stamps on finished places with 2 new ones'])
    expect(finishedStamped(state.gd)).toHaveLength(0)
    expect(stampBudget(state.gd).stamps).toBe(100)
    const after = editorStamps(state.gd)
    expect(after.filter((t) => t.region === 'Hateno')).toHaveLength(14)
    expect(after.filter((t) => t.region === 'Eldin')).toHaveLength(42)
  })

  it('removes all editor stamps after confirming, keeping the player icons', async () => {
    const user = userEvent.setup()
    const gd = load()
    const own = readIcons(gd)
    applyStampPlan(gd, 'shrines', null)
    const { state, Harness } = makeHarness(GameData.parse(gd.bytes))
    render(<Harness Tab={StampsTab} />)
    await user.click(screen.getByRole('button', { name: 'Remove all editor stamps' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^Remove \d+ stamps?$/ }))
    expect(readIcons(state.gd).map(({ icon, x, y, z }) => ({ icon, x, y, z }))).toEqual(own.map(({ icon, x, y, z }) => ({ icon, x, y, z })))
    expect(state.labels[0]).toMatch(/^Removed \d+ editor stamps?$/)
  })

  it('keeps a stamp on a finished place while another unfinished item with the same icon sits there', () => {
    const gd = load()
    const quests = getTargets(gd, 'sideQuests').filter((t) => !t.done && !t.dlc && t.x !== undefined)
    const loc = getTargets(gd, 'locations').find(
      (l) => !l.done && quests.some((q) => Math.hypot(q.x! - l.x!, q.z! - l.z!) <= 2),
    )!
    expect(loc).toBeDefined()
    expect(stampTargets(gd, [loc], 'chest')).toBe(1)
    markDone(gd, [loc])
    expect(finishedStamped(gd).map((t) => t.id)).toContain(loc.id)
    expect(removableFinished(gd).map((t) => t.id)).not.toContain(loc.id)
  })

  it('lists current icons as kept vs editor', () => {
    const { Harness } = makeHarness(load())
    render(<Harness Tab={StampsTab} />)
    expect(screen.getByRole('heading', { name: 'Your stamps & pins (kept) · 48' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Editor stamps · 0' })).toBeInTheDocument()
  })
})
