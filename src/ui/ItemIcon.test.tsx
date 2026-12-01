// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ItemIcon, hasItemIcon, iconActor } from './ItemIcon'

describe('ItemIcon', () => {
  it('renders a decorative picture from public/items', () => {
    const { container } = render(<ItemIcon actor="Weapon_Sword_001" size={40} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(`${import.meta.env.BASE_URL}items/Weapon_Sword_001.webp`)
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.getAttribute('width')).toBe('40')
  })

  it('uses the base piece picture for upgraded armor', () => {
    expect(iconActor('Armor_015_Head')).toBe('Armor_001_Head')
    const { container } = render(<ItemIcon actor="Armor_015_Head" />)
    expect(container.querySelector('img')!.getAttribute('src')).toMatch(/items\/Armor_001_Head\.webp$/)
  })

  it('falls back to a glyph for items without a picture', () => {
    expect(hasItemIcon('Obj_RemoteBomb')).toBe(false)
    const { container } = render(<ItemIcon actor="Obj_RemoteBomb" />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByTestId('item-icon-fallback')).toHaveAttribute('aria-hidden', 'true')
  })

  it('falls back to a glyph when the picture fails to load', () => {
    const { container } = render(<ItemIcon actor="Item_Fruit_A" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByTestId('item-icon-fallback')).toBeInTheDocument()
  })
})
