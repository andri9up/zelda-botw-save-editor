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
// The map (Leaflet + marker data) is only loaded when opened.
const MapPage = lazy(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })))

export type Route = 'home' | 'saves' | 'edit' | 'restore' | 'about' | 'map'

function readRoute(): Route {
  const h = window.location.hash.replace(/^#\/?/, '')
  return (['saves', 'edit', 'restore', 'about', 'map'] as const).find((r) => h.startsWith(r)) ?? 'home'
}

/** Routes that keep the slot open in the editor (the map reads and edits the open save). */
const keepsSession = (r: Route) => r === 'edit' || r === 'map'

export function App() {
  const { slots, session, toasts, closeSlot } = useSession()
  const [prefs, setPrefs] = usePrefs()
  const [route, setRoute] = useState<Route>(readRoute)
  // A shared map link should open the map, not the first-visit guide.
  const [guideOpen, setGuideOpen] = useState(() => !prefs.guideSeen && readRoute() !== 'map')

  const sessionRef = useRef(session)
  sessionRef.current = session
  const routeRef = useRef(route)
  routeRef.current = route
  useEffect(() => {
    // Browser Back/Forward: don't silently drop unsaved edits.
    const on = () => {
      const next = readRoute()
      const s = sessionRef.current
      if (s && !keepsSession(next)) {
        if (s.dirty && !window.confirm('You have unsaved changes in this slot. Leave without saving them?')) {
          window.history.replaceState(null, '', routeRef.current === 'map' ? '#/map' : '#/edit')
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

  // With a slot open (editor, or the map showing it), leaving asks about unsaved changes first.
  const inEditor = !!session && keepsSession(view)
  const nav = (to: Route) => (inEditor && !keepsSession(to) ? leaveEditor(to) : go(to))

  const leaveEditor = (to: Route) => {
    if (session?.dirty && !window.confirm('You have unsaved changes in this slot. Leave without saving them?')) return
    sessionRef.current = null // already confirmed; the hashchange guard must not ask again
    closeSlot()
    go(to)
  }

  return (
    <div className={`app${view === 'map' ? ' app-full' : ''}`}>
      <header className="topbar">
        <button type="button" className="brand" onClick={() => nav('home')}>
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
            <button type="button" className="btn btn-ghost" onClick={() => nav('saves')}>
              <Icon name="list" /> <span className="nav-label">My saves</span>
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setGuideOpen(true)}>
            <Icon name="folder" /> <span className="nav-label">Find my save folder</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-current={view === 'map' ? 'page' : undefined}
            onClick={() => go('map')}
          >
            <Icon name="map" /> <span className="nav-label">Map</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => nav('restore')}>
            <Icon name="restore" /> <span className="nav-label">Restore backup</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => nav('about')}>
            <Icon name="info" /> <span className="nav-label">About</span>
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
        {view === 'map' && (
          <Suspense fallback={<div className="page empty">Opening the map…</div>}>
            <MapPage onOpenEditor={() => go('edit')} onLoadSave={() => go('home')} />
          </Suspense>
        )}
      </main>

      {view !== 'edit' && view !== 'map' && (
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
