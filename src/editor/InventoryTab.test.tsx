// @vitest-environment jsdom
import { useCallback, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InventoryTab } from './InventoryTab'
import type { TabProps } from './types'
import { GameData } from '../lib/save/gamedata'
import { readPouch, writePouch } from '../lib/save/inventory'
import { CATALOG } from '../lib/data/items'
import { hasFixtures, readFixture } from '../test/fixtures'

interface Harness {
  gd: () => GameData
  labels: string[]
  errors: string[]
}

function setup(prepare?: (gd: GameData) => void): Harness {
  const h: Harness = { gd: () => current, labels: [], errors: [] }
  let current = GameData.parse(readFixture('1/game_data.sav'))
  prepare?.(current)
  function Wrapper() {
    const [gd, setGd] = useState(current)
    const edit = useCallback<TabProps['edit']>((label, fn) => {
      const next = current.clone()
      try {
        fn(next)
      } catch (e) {
        h.errors.push(e instanceof Error ? e.message : String(e))
        return false
      }
      if (next.equals(current)) return false
      current = next
      h.labels.push(label)
      setGd(next)
      return true
    }, [])
    return <InventoryTab gd={gd} edit={edit} slot={{} as TabProps['slot']} toast={() => {}} />
  }
  render(<Wrapper />)
  return h
}

const items = (h: Harness) => readPouch(h.gd()).items
const row = (name: string) => screen.getByRole('group', { name })

describe.skipIf(!hasFixtures)('InventoryTab (real save)', () => {
  it('shows section counts and the unlocked weapon slots', () => {
    setup()
    expect(screen.getByRole('tab', { name: /Weapons\s*10\/20/ })).toBeInTheDocument()
    expect(screen.getByText(/10 of 20 slots used · 10 slots unlocked/)).toBeInTheDocument()
    expect(within(row('Scimitar of the Seven')).getByText('Equipped')).toBeInTheDocument()
  })

  it('repairs a damaged weapon', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('button', { name: 'Repair Scimitar of the Seven' }))
    expect(items(h).find((i) => i.actor === 'Weapon_Sword_052')!.value).toBe(6000)
    expect(h.labels).toEqual(['Repaired Scimitar of the Seven'])
  })

  it('does not rewrite an over-max durability or a ×1000 bonus just by tabbing through', async () => {
    const user = userEvent.setup()
    const h = setup()
    const six = within(row('Sword of the Six Sages')).getByLabelText('Durability')
    expect(six).toHaveValue('65436')
    await user.click(six)
    await user.tab()
    const mult = within(row('Torch')).getByLabelText('Throw distance')
    expect(mult).toHaveValue('1.527')
    await user.click(mult)
    await user.tab()
    expect(h.labels).toEqual([])
  })

  it('changes a material count', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('tab', { name: /Materials/ }))
    const count = within(row('Palm Fruit')).getByLabelText('Count')
    await user.clear(count)
    await user.type(count, '250{Enter}')
    expect(items(h).find((i) => i.actor === resolveActor(h, 'Palm Fruit'))!.value).toBe(250)
    expect(h.labels).toEqual(['Set Palm Fruit count to 250'])
  })

  it('adds a new material through the dialog', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('tab', { name: /Materials/ }))
    await user.click(screen.getByRole('button', { name: 'Add material' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Search by name'), 'rhino')
    const howMany = within(dialog).getByLabelText('How many to add')
    await user.clear(howMany)
    await user.type(howMany, '12{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Add 12 Energetic Rhino Beetle' }))
    const added = items(h).find((i) => i.actor === 'Animal_Insect_AA')!
    expect(added).toMatchObject({ type: 'material', value: 12 })
    expect(h.labels).toEqual(['Added 12 Energetic Rhino Beetle'])
    // stays in the material group (pouch order is enforced on write)
    const types = items(h).map((i) => i.type)
    expect(types.lastIndexOf('material')).toBeLessThan(types.indexOf('food'))
  })

  it('adds arrows to an existing stack even when all 6 arrow slots are used', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('tab', { name: /Arrows/ }))
    await user.click(screen.getByRole('button', { name: 'Add arrow' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add 20 Fire Arrow' }))
    expect(items(h).filter((i) => i.type === 'arrow')).toHaveLength(6)
    expect(items(h).find((i) => i.actor === 'FireArrow')!.value).toBe(58)
    expect(h.labels).toEqual(['Added 20 Fire Arrow'])
  })

  it('asks before removing a weapon with a bonus, and keeps other bonuses in place', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('button', { name: 'Remove Korok Leaf' }))
    expect(h.labels).toEqual(['Removed Korok Leaf'])
    expect(items(h).find((i) => i.actor === 'Weapon_Sword_043')!.mod).toEqual({ flag: 0x80000008, value: 1527 })

    await user.click(screen.getByRole('button', { name: 'Remove Torch' }))
    const dialog = screen.getByRole('dialog')
    expect(h.labels).toHaveLength(1)
    await user.click(within(dialog).getByRole('button', { name: 'Remove Torch' }))
    expect(items(h).some((i) => i.actor === 'Weapon_Sword_043')).toBe(false)
    expect(items(h).filter((i) => i.type === 'sword')).toHaveLength(8)
  })

  it('changes a weapon bonus and the yellow tier', async () => {
    const user = userEvent.setup()
    const h = setup()
    const scim = row('Scimitar of the Seven')
    await user.selectOptions(within(scim).getByLabelText('Bonus'), 'Attack Up')
    expect(items(h).find((i) => i.actor === 'Weapon_Sword_052')!.mod).toEqual({ flag: 0x001, value: 10 })
    await user.click(within(row('Scimitar of the Seven')).getByLabelText(/Top tier/))
    expect(items(h).find((i) => i.actor === 'Weapon_Sword_052')!.mod).toEqual({ flag: 0x80000001, value: 10 })
    expect(h.labels).toEqual(['Gave Scimitar of the Seven the Attack Up bonus', 'Made Scimitar of the Seven bonus top tier (★)'])
  })

  it('upgrades armor by swapping the actor and keeps the dye', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('tab', { name: /Armor/ }))
    const hood = items(h).find((i) => i.actor === 'Armor_002_Head')!
    await user.selectOptions(within(row('Hylian Hood ★')).getByLabelText('Upgrade level'), 'Level 2 (★★)')
    expect(within(row('Hylian Hood ★★')).getByLabelText('Upgrade level')).toHaveFocus()
    const after = items(h).find((i) => i.actor === 'Armor_003_Head')!
    expect(after.value).toBe(hood.value)
    expect(items(h).some((i) => i.actor === 'Armor_002_Head')).toBe(false)
    expect(h.labels).toEqual(['Upgraded Hylian Hood to ★2'])
  })

  it('shows unknown actors as-is and leaves them out of bulk edits', async () => {
    const user = userEvent.setup()
    const h = setup((gd) => {
      const p = readPouch(gd)
      p.items.push({ actor: 'Item_FromAMod_01', type: 'material', value: 7, equipped: false })
      writePouch(gd, p)
    })
    await user.click(screen.getByRole('tab', { name: /Materials/ }))
    const odd = row('Item_FromAMod_01')
    expect(within(odd).getByText('Unknown item')).toBeInTheDocument()
    expect(within(odd).queryByLabelText('Count')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Set all materials to 999' }))
    expect(items(h).find((i) => i.actor === 'Item_FromAMod_01')!.value).toBe(7)
    expect(items(h).find((i) => i.actor === resolveActor(h, 'Palm Fruit'))!.value).toBe(999)
  })

  it('warns strongly before removing the Paraglider', async () => {
    const user = userEvent.setup()
    const h = setup()
    expect(items(h).some((i) => i.actor === 'PlayerStole2')).toBe(true)
    await user.click(screen.getByRole('tab', { name: /Key items/ }))
    await user.click(screen.getByRole('button', { name: 'Remove Paraglider' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/break your save/)
    expect(h.labels).toEqual([])
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(items(h).some((i) => i.actor === 'PlayerStole2')).toBe(true)
  })

  it('adds a dish with recipe data and edits its hearts', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('tab', { name: /Food/ }))
    const before = items(h).filter((i) => i.type === 'food').length
    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Search by name'), 'mushroom skewer')
    const btn = within(dialog).getAllByRole('button', { name: /^Add Mushroom Skewer$/ })[0]
    await user.click(btn)
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    const foods = items(h).filter((i) => i.type === 'food')
    expect(foods).toHaveLength(before + 1)
    const dish = foods[foods.length - 1]
    expect(dish.cook?.recover).toEqual([4, 0])

    const groups = screen.getAllByRole('group', { name: 'Mushroom Skewer' })
    const hearts = within(groups[groups.length - 1]).getByLabelText('Hearts restored')
    await user.clear(hearts)
    await user.type(hearts, '3.5{Enter}')
    expect(items(h).filter((i) => i.type === 'food').at(-1)!.cook?.recover).toEqual([14, 0])
  })
})

function resolveActor(_h: Harness, name: string): string {
  return CATALOG.find((c) => c.name === name)!.actor
}

describe.skipIf(!hasFixtures)('InventoryTab unlock limits', () => {
  it('lets durability go past the normal maximum only when unlocked', async () => {
    localStorage.removeItem('botw-editor-unlock-limits')
    const h = setup()
    const field = screen.getAllByLabelText('Durability')[2] // Scimitar of the Seven, full 60
    await userEvent.clear(field)
    await userEvent.type(field, '500{Enter}')
    expect(Number((field as HTMLInputElement).value)).toBe(60)
    await userEvent.click(screen.getByLabelText(/Unlock limits/))
    const field2 = screen.getAllByLabelText('Durability')[2]
    await userEvent.clear(field2)
    await userEvent.type(field2, '500{Enter}')
    expect(readPouch(h.gd()).items.find((i) => i.actor === 'Weapon_Sword_052')!.value).toBe(50000)
    await userEvent.click(screen.getByRole('button', { name: /Set Scimitar of the Seven durability to 65,535/ }))
    expect(readPouch(h.gd()).items.find((i) => i.actor === 'Weapon_Sword_052')!.value).toBe(6553500)
  })
})
