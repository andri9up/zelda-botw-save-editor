import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from './state/session'
import { usePrefs } from './state/prefs'
import { Icon } from './ui/Icon'
import { HomePage } from './pages/HomePage'
import { SavesPage } from './pages/SavesPage'
import { RestorePage } from './pages/RestorePage'
import { AboutPage } from './pages/AboutPage'
import { GuideModal } from './pages/GuideModal'

// The editor carries the big game-data tables; load it only when a save is opened.
const EditorPage = lazy(() => import('./pages/EditorPage').then((m) => ({ default: m.EditorPage })))

export type Route = 'home' | 'saves' | 'edit' | 'restore' | 'about'

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '')
  return (['saves', 'edit', 'restore', 'about'] as const).find((r) => h.startsWith(r)) ?? 'home'
}

export function App() {
  const { slots, session, toasts, closeSlot } = useSession()
  const [prefs, setPrefs] = usePrefs()
  const [route, setRoute] = useState<Route>(readRoute)
  const [guideOpen, setGuideOpen] = useState(!prefs.guideSeen)

  const sessionRef = useRef(session)
  sessionRef.current = session
  useEffect(() => {
    // Browser Back/Forward: don't silently drop unsaved edits.
    const on = () => {
      const next = readRoute()
      const s = sessionRef.current
      if (s && next !== 'edit') {
        if (s.dirty && !window.confirm('You have unsaved changes in this slot. Leave without saving them?')) {
          window.history.replaceState(null, '', '#/edit')
          return
        }
        closeSlot()
      }
      setRoute(next)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [closeSlot])

  const closeGuide = useCallback(() => {
    setGuideOpen(false)
    setPrefs({ guideSeen: true })
  }, [setPrefs])

  const go = useCallback((r: Route) => {
    window.location.hash = r === 'home' ? '' : `/${r}`
    setRoute(r)
    window.scrollTo({ top: 0 })
  }, [])

  // Pages that need loaded data fall back gracefully.
  let view: Route = route
  if (view === 'saves' && !slots.length) view = 'home'
  if (view === 'edit' && !session) view = slots.length ? 'saves' : 'home'

  const leaveEditor = (to: Route) => {
    if (session?.dirty && !window.confirm('You have unsaved changes in this slot. Leave without saving them?')) return
    sessionRef.current = null // already confirmed; the hashchange guard must not ask again
    closeSlot()
    go(to)
  }

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => (view === 'edit' ? leaveEditor('home') : go('home'))}>
          <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="17" y="9" width="30" height="46" rx="6" fill="none" stroke="var(--accent)" strokeWidth="4" />
            <circle cx="32" cy="32" r="8" fill="none" stroke="var(--accent)" strokeWidth="4" />
            <circle cx="32" cy="32" r="2.5" fill="var(--accent)" />
          </svg>
          <span>
            <span className="brand-name">BotW Save Editor</span>
            <span className="brand-sub">Breath of the Wild · 100% helper</span>
          </span>
        </button>
        <nav aria-label="Main">
          {slots.length > 0 && view !== 'saves' && (
            <button type="button" className="btn btn-ghost" onClick={() => (view === 'edit' ? leaveEditor('saves') : go('saves'))}>
              <Icon name="list" /> My saves
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setGuideOpen(true)}>
            <Icon name="folder" /> Find my save folder
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => (view === 'edit' ? leaveEditor('restore') : go('restore'))}>
            <Icon name="restore" /> Restore backup
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => (view === 'edit' ? leaveEditor('about') : go('about'))}>
            <Icon name="info" /> About
          </button>
        </nav>
      </header>

      <main className="page-wrap" style={{ flex: 1 }}>
        {view === 'home' && <HomePage prefs={prefs} setPrefs={setPrefs} onOpenGuide={() => setGuideOpen(true)} onLoaded={() => go('saves')} />}
        {view === 'saves' && <SavesPage onOpen={() => go('edit')} onOpenGuide={() => setGuideOpen(true)} prefs={prefs} />}
        {view === 'edit' && (
          <Suspense fallback={<div className="page empty">Opening the editor…</div>}>
            <EditorPage prefs={prefs} setPrefs={setPrefs} onBack={() => leaveEditor('saves')} />
          </Suspense>
        )}
        {view === 'restore' && <RestorePage prefs={prefs} />}
        {view === 'about' && <AboutPage />}
      </main>

      {view !== 'edit' && (
        <footer className="footer">
          <span>Unofficial fan tool. Not affiliated with or endorsed by Nintendo. The Legend of Zelda is a trademark of Nintendo.</span>
          <span>Runs entirely in your browser. Your save files are never uploaded.</span>
        </footer>
      )}

      {guideOpen && <GuideModal prefs={prefs} onClose={closeGuide} onChoose={(platform, os) => setPrefs({ platform, os, guideSeen: true })} />}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.kind === 'error' ? ' toast-error' : ''}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
