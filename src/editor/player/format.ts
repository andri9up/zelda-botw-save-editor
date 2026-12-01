/** Display helpers for the Player tab. Pure functions so they can be unit tested. */

const QUARTER_TEXT = ['', '¼', '½', '¾']

/** 37 quarter hearts → "9¼ hearts". */
export function formatHearts(quarters: number): string {
  const whole = Math.floor(quarters / 4)
  const frac = QUARTER_TEXT[quarters % 4] ?? ''
  const n = `${whole}${frac}`
  return whole === 1 && !frac ? '1 heart' : `${n} hearts`
}

/** Extra stamina vessels on top of the first wheel (1000 = 1 wheel, 200 = 1 vessel). */
export function staminaToVessels(stamina: number): number {
  return Math.round((stamina - 1000) / 200)
}

export function vesselsToStamina(vessels: number): number {
  return 1000 + vessels * 200
}

/** 4 → "1 wheel + 4 vessels", 5 → "2 wheels", 10 → "3 wheels". */
export function formatStamina(vessels: number): string {
  const wheels = 1 + Math.floor(vessels / 5)
  const rest = vessels % 5
  const w = wheels === 1 ? '1 wheel' : `${wheels} wheels`
  if (!rest) return w
  return `${w} + ${rest} ${rest === 1 ? 'vessel' : 'vessels'}`
}

/** Hours (0..24, fractional) → "04:41". */
export function formatClock(hours: number): string {
  const total = Math.floor((((hours % 24) + 24) % 24) * 60 + 1e-6)
  const h = Math.floor(total / 60) % 24
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export const fmtNum = (n: number) => n.toLocaleString('en-US')
