// ABOUTME: The entry point: mounts React under the locale provider, the reader's pick of tags and a hash router.
// ABOUTME: HashRouter because the build is static, with no server to reroute deep paths.

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { LocaleProvider } from './lib/i18n/context'
import { TagPickProvider } from './lib/tagPick'
import './index.css'

// HashRouter rather than BrowserRouter: the build is served statically (GitHub Pages, or a
// double-click on dist/index.html), with no server able to reroute deep paths.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <TagPickProvider>
        <HashRouter>
          <App />
        </HashRouter>
      </TagPickProvider>
    </LocaleProvider>
  </StrictMode>,
)
