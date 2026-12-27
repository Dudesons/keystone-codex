// ABOUTME: The route table: home, a dungeon's briefing, its codex (with a mob focused or not), its route and that route's briefing.
// ABOUTME: Wrapped in the search palette, a loading line, a boundary that offers a reload when a page will not load, and one above it for a page that throws.

import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Home from './routes/Home'
import HighlightsPage from './routes/HighlightsPage'
import TipsIndex from './routes/TipsIndex'
import CrashBoundary from './components/CrashBoundary'
import LoadBoundary from './components/LoadBoundary'
import PageLoading from './components/PageLoading'
import { SearchProvider } from './components/SearchPalette'
import { asLoadError } from './lib/codex'
import { isRoutePage } from './lib/routeAddress'

// The map, the route editor and the collaboration stack weigh more than the rest of the app
// together, and only this page uses them.
const DungeonPage = lazy(() => asLoadError('the dungeon page', () => import('./routes/DungeonPage')))

export default function App() {
  const { pathname } = useLocation()
  return (
    <CrashBoundary resetKey={pathname} onRoutePage={isRoutePage(pathname)}>
      <LoadBoundary resetKey={pathname}>
        <SearchProvider>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/tips" element={<TipsIndex />} />
              <Route path="/d/:slug" element={<HighlightsPage />} />
              <Route path="/d/:slug/codex" element={<DungeonPage mode="codex" />} />
              <Route path="/d/:slug/codex/mob/:npcId" element={<DungeonPage mode="codex" />} />
              <Route path="/d/:slug/route" element={<DungeonPage mode="route" />} />
              <Route path="/d/:slug/route/briefing" element={<DungeonPage mode="route" view="briefing" />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </SearchProvider>
      </LoadBoundary>
    </CrashBoundary>
  )
}
