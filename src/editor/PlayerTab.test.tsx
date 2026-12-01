// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { GameData } from '../lib/save/gamedata'
import { hasFixtures, readFixture } from '../test/fixtures'
import { PlayerTab } from './PlayerTab'
import { TabHarness, type EditLog } from './player/harness'
import { formatClock, formatHearts, formatStamina, staminaToVessels } from './player/format'

describe('player format helpers', () => {
  it('formats hearts, stamina and clock', () => {
    expect(formatHearts(36)).toBe('9 hearts')
    expect(formatHearts(37)).toBe('9¼ hearts')
    expect(formatHearts(4)).toBe('1 heart')
    expect(staminaToVessels(1800)).toBe(4)
    expect(formatStamina(4)).toBe('1 wheel + 4 vessels')
    expect(formatStamina(5)).toBe('2 wheels')
    expect(formatStamina(6)).toBe('2 wheels + 1 vessel')
    expect(formatClock(70.29 / 15)).toBe('04:41')
    expect(formatClock(23.9999)).toBe('23:59')
  })
})

function setup() {
  const gd = GameData.parse(readFixture('1/game_data.sav'))
  const log: EditLog = { gd, labels: [] }
  render(<TabHarness Tab={PlayerTab} initial={gd} log={log} />)
  return log
}

function typeInto(label: string, value: string) {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}

describe.skipIf(!hasFixtures)('PlayerTab (slot 1)', () => {
  it('shows the current values', () => {
    setup()
    expect(screen.getByLabelText('Rupees')).toHaveValue('1454')
    expect(screen.getByLabelText('Max hearts')).toHaveValue('9')
    expect(screen.getByLabelText('Stamina')).toHaveValue('4')
    expect(screen.getByText('Day 51, 04:41')).toBeInTheDocument()
    expect(screen.getByText('14 of 900')).toBeInTheDocument()
    expect(screen.getByText('Hyrule, map square G-2')).toBeInTheDocument()
  })

  it('writes rupees and Mons', () => {
    const log = setup()
    typeInto('Rupees', '5000')
    expect(log.gd.getS32('CurrentRupee')).toBe(5000)
    expect(log.labels).toEqual(['Set rupees to 5,000'])
    fireEvent.click(screen.getByRole('button', { name: 'Max Mons' }))
    expect(log.gd.getS32('CurrentMamo')).toBe(999_999)
  })

  it('writes max hearts and refills current hearts', () => {
    const log = setup()
    typeInto('Max hearts', '20')
    expect(log.gd.getS32('MaxHartValue')).toBe(80)
    expect(log.gd.getS32('CurrentHart')).toBe(80)
    expect(log.labels).toEqual(['Set max hearts to 20'])
  })

  it('writes stamina in vessel steps', () => {
    const log = setup()
    fireEvent.change(screen.getByLabelText('Stamina'), { target: { value: '7' } })
    expect(log.gd.getF32('StaminaMax')).toBe(2400)
    expect(log.gd.getF32('StaminaCurrentMax')).toBe(2400)
    expect(log.labels).toEqual(['Set stamina to 2 wheels + 2 vessels'])
  })

  it('does not shrink weapon slots below the weapons Link carries', () => {
    const log = setup()
    typeInto('Weapon slots', '8')
    expect(log.gd.getS32('WeaponPorchStockNum')).toBe(10)
    typeInto('Weapon slots', '15')
    expect(log.gd.getS32('WeaponPorchStockNum')).toBe(15)
  })

  it('removing a base rune also removes its upgrade, and blocks the upgrade', () => {
    const log = setup()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Remote Bomb$/ }))
    expect(log.gd.getBool('IsGet_Obj_RemoteBomb')).toBe(false)
    expect(log.gd.getBool('IsGet_Obj_RemoteBombLv2')).toBe(false)
    expect(screen.getByRole('checkbox', { name: /Remote Bomb \+/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Master Cycle Zero/ }))
    expect(log.gd.getBool('IsGet_Obj_Motorcycle')).toBe(true)
  })

  it('shows champion abilities from the pouch', () => {
    setup()
    expect(screen.getAllByText('Earned, turned on')).toHaveLength(3)
    expect(screen.getAllByText('Not earned')).toHaveLength(1)
  })
})
