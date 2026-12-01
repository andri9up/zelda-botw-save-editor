import { useState } from 'react'
import iconList from '../data/item-icons.json'
import { resolveItem, type PouchType } from '../lib/data/items'
import { Icon, type IconName } from './Icon'

/**
 * Item picture from public/items/<actor>.webp (built by scripts/build-icons.mjs from Marc Robledo's
 * savegame-editors sprite sheets; the artwork is Nintendo's). Decorative: the item name is always next
 * to it, so alt is empty. Items without a picture get a neutral glyph from our own icon set.
 */
const HAS_ICON = new Set<string>(iconList)

const GLYPH: Record<PouchType, IconName> = {
  sword: 'sword',
  bow: 'sword',
  arrow: 'sword',
  shield: 'sword',
  armor: 'bag',
  material: 'leaf',
  food: 'heart',
  key: 'star',
}

/** Armor upgrade tiers share the base piece's picture. */
export function iconActor(actor: string): string {
  return resolveItem(actor).base?.actor ?? actor
}

export function hasItemIcon(actor: string): boolean {
  return HAS_ICON.has(iconActor(actor))
}

export function ItemIcon({ actor, size = 36 }: { actor: string; size?: number }) {
  const a = iconActor(actor)
  const [failed, setFailed] = useState<string | null>(null)
  const box = { width: size, height: size }
  if (!HAS_ICON.has(a) || failed === a) {
    const r = resolveItem(actor)
    const glyph: IconName = r.catalog?.category === 'rune' ? 'rune' : r.type ? GLYPH[r.type] : 'chest'
    return (
      <span className="item-icon item-icon-fallback" style={box} aria-hidden="true" data-testid="item-icon-fallback">
        <Icon name={glyph} size={Math.round(size * 0.5)} />
      </span>
    )
  }
  return (
    <img
      className="item-icon"
      src={`${import.meta.env.BASE_URL}items/${a}.webp`}
      width={size}
      height={size}
      style={box}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(a)}
    />
  )
}
