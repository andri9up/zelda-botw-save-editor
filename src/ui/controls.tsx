import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
  suffix,
  disabled,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  hint?: ReactNode
  suffix?: string
  disabled?: boolean
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = (raw: string) => {
    if (!raw.trim()) return setText(String(value)) // emptied field = keep the old value
    const n = Number(raw.replace(/[, ]/g, ''))
    if (!Number.isFinite(n)) return setText(String(value))
    const v = Math.min(max, Math.max(min, Math.round(n / step) * step))
    setText(String(v))
    if (v !== value) onChange(v)
  }
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="number-field">
        <button type="button" className="btn" aria-label={`Decrease ${label}`} disabled={disabled || value <= min} onClick={() => commit(String(value - step))}>
          <Icon name="minus" size={16} />
        </button>
        <input
          id={id}
          className="input"
          inputMode="numeric"
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit((e.target as HTMLInputElement).value)
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              commit(String(value + step))
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              commit(String(value - step))
            }
          }}
        />
        <button type="button" className="btn" aria-label={`Increase ${label}`} disabled={disabled || value >= max} onClick={() => commit(String(value + step))}>
          <Icon name="plus" size={16} />
        </button>
      </div>
      {(hint || suffix) && (
        <span className="field-hint">
          {suffix}
          {suffix && hint ? ' · ' : ''}
          {hint}
        </span>
      )}
    </div>
  )
}

export function Progress({ done, total, label }: { done: number; total: number; label?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div
      className={`progress${done === total && total > 0 ? ' progress-done' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

export function CopyButton({ text, label = 'Copy', small }: { text: string; label?: string; small?: boolean }) {
  const [copied, setCopied] = useState(false)
  const t = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(t.current), [])
  return (
    <button
      type="button"
      className={`btn ${small ? 'btn-s' : ''}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
        } catch {
          const ta = document.createElement('textarea')
          ta.value = text
          document.body.appendChild(ta)
          ta.select()
          document.execCommand('copy')
          ta.remove()
        }
        setCopied(true)
        window.clearTimeout(t.current)
        t.current = window.setTimeout(() => setCopied(false), 1800)
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} size={15} />
      {copied ? 'Copied' : label}
    </button>
  )
}

export function Modal({
  title,
  onClose,
  children,
  wide,
  labelledBy,
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  wide?: boolean
  labelledBy?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  // Keep the latest onClose without re-running the focus effect (re-running it would steal focus from inputs).
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
      if (e.key !== 'Tab' || !ref.current) return
      // Keep keyboard focus inside the dialog.
      const items = ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy ?? id} tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="btn btn-ghost icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { id: T; label: ReactNode }[]
  value: T
  onChange: (id: T) => void
  label: string
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          className="tab"
          aria-selected={t.id === value}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const i = tabs.findIndex((x) => x.id === value)
            if (e.key === 'ArrowRight') onChange(tabs[(i + 1) % tabs.length].id)
            if (e.key === 'ArrowLeft') onChange(tabs[(i - 1 + tabs.length) % tabs.length].id)
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Notice({ kind = 'info', children, icon }: { kind?: 'info' | 'warn' | 'danger' | 'plain'; children: ReactNode; icon?: boolean }) {
  return (
    <div className={`notice ${kind === 'plain' ? '' : `notice-${kind}`}`} role={kind === 'danger' ? 'alert' : undefined}>
      {icon !== false && kind !== 'plain' && <Icon name={kind === 'info' ? 'info' : 'warn'} />}
      <div>{children}</div>
    </div>
  )
}
