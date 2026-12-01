import { Fragment } from 'react'

/** Item stats as one line of text. Each stat stays on one line; wrapping happens between stats. */
export function StatLine({ parts }: { parts: string[] }) {
  if (!parts.length) return null
  return (
    <div className="item-stats num">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          <span className="nowrap">{p}</span>
        </Fragment>
      ))}
    </div>
  )
}
