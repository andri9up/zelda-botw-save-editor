import { useId } from 'react'

const HEART = 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'

/** Decorative row of heart outlines, filled in quarters. Screen readers get the text count instead. */
export function HeartRow({ quarters, size = 18 }: { quarters: number; size?: number }) {
  const id = useId()
  const count = Math.ceil(quarters / 4)
  return (
    <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 2, maxWidth: size * 10 + 18, color: 'var(--text)' }}>
      {Array.from({ length: count }, (_, i) => {
        const fill = Math.min(4, quarters - i * 4) / 4
        const clip = `${id}-h${i}`
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24">
            <defs>
              <clipPath id={clip}>
                <rect x="0" y="0" width={24 * fill} height="24" />
              </clipPath>
            </defs>
            <path d={HEART} fill="currentColor" clipPath={`url(#${clip})`} />
            <path d={HEART} fill="none" stroke="var(--text-2)" strokeWidth={1.5} strokeLinejoin="round" />
          </svg>
        )
      })}
    </div>
  )
}
