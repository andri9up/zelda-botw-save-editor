// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GameData } from '../lib/save/gamedata'
import { hasFixtures, readFixture } from '../test/fixtures'
import { makeSave } from '../test/synthetic'
import { HorsesTab } from './HorsesTab'
import { TabHarness, type EditLog } from './player/harness'

function setup(gd = GameData.parse(readFixture('1/game_data.sav'))) {
  const log: EditLog = { gd, labels: [] }
  render(<TabHarness Tab={HorsesTab} initial={gd} log={log} />)
  return log
}

describe('HorsesTab', () => {
  it('shows the empty state when no horse is registered', () => {
    setup(GameData.parse(makeSave({ CurrentRupee: [0] })))
    expect(screen.getByText('No horses registered. Tame a horse and register it at a stable first.')).toBeInTheDocument()
  })
})

describe.skipIf(!hasFixtures)('HorsesTab (slot 1)', () => {
  it('lists the three registered horses', () => {
    setup()
    expect(screen.getAllByLabelText('Name').map((i) => (i as HTMLInputElement).value)).toEqual(['kuda', 'legem', 'sapi'])
    expect(screen.getAllByText('Out with Link')).toHaveLength(1)
  })

  it('renames a horse on blur', () => {
    const log = setup()
    const input = screen.getAllByLabelText('Name')[1]
    fireEvent.change(input, { target: { value: 'Storm' } })
    expect(log.gd.getString('Horse_UserName', 64, 1)).toBe('legem')
    fireEvent.blur(input)
    expect(log.gd.getString('Horse_UserName', 64, 1)).toBe('Storm')
    expect(log.labels).toEqual(['Renamed horse "legem" to "Storm"'])
  })

  it('warns about long names and refuses names that do not fit', () => {
    const log = setup()
    const input = screen.getAllByLabelText('Name')[0]
    fireEvent.change(input, { target: { value: 'Supercalifragilistic' } })
    expect(screen.getByText(/Longer than about 10 characters/)).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'x'.repeat(64) } })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    fireEvent.blur(input)
    expect(log.labels).toEqual([])
  })

  it('sets bond with the slider and the Max bond button', () => {
    const log = setup()
    const slider = screen.getAllByLabelText('Bond')[0]
    fireEvent.change(slider, { target: { value: '40' } })
    fireEvent.pointerUp(slider)
    expect(log.gd.getF32('Horse_Familiarity', 0)).toBeCloseTo(0.4)
    fireEvent.click(screen.getAllByRole('button', { name: 'Max bond' })[1])
    expect(log.gd.getF32('Horse_Familiarity', 1)).toBe(1)
    expect(log.labels).toEqual(["Set kuda's bond to 40%", "Set legem's bond to 100%"])
  })

  it('changes saddle, bridle and coat', () => {
    const log = setup()
    fireEvent.change(screen.getAllByLabelText('Saddle')[2], { target: { value: 'GameRomHorseSaddle_02' } })
    expect(log.gd.getString('Horse_SaddleName', 64, 2)).toBe('GameRomHorseSaddle_02')
    fireEvent.change(screen.getAllByLabelText('Bridle')[2], { target: { value: 'GameRomHorseReins_05' } })
    expect(log.gd.getString('Horse_ReinsName', 64, 2)).toBe('GameRomHorseReins_05')
    fireEvent.change(screen.getAllByLabelText('Coat and breed')[0], { target: { value: 'GameRomHorse00L' } })
    expect(log.gd.getString('Horse_ActorName', 64, 0)).toBe('GameRomHorse00L')
    expect(log.gd.getString('Horse_ManeName', 64, 0)).toBe('Horse_Link_Mane_00L')
  })
})
