// ABOUTME: Catches whatever a page throws while rendering, and shows what broke with a way out instead of a blank screen.
// ABOUTME: Stands above LoadBoundary, which keeps the load failures; a new address clears it.

import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n/context'
import ReloadButton from './ReloadButton'

interface Props {
  /** The page's address: a new one clears the screen, so the reader can leave the page that broke. */
  resetKey: string
  /** Whether that address is a route page: the screen then says where a route is kept. */
  onRoutePage: boolean
  /** What the button does. Reloads the window unless a test hands it a recorder. */
  onReload?: () => void
  children: ReactNode
}

interface State {
  /** Kept apart from `error`: anything can be thrown, `undefined` included. */
  failed: boolean
  error: unknown
}

export default class CrashBoundary extends Component<Props, State> {
  state: State = { failed: false, error: undefined }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, error: undefined })
    }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <Crashed error={this.state.error} onRoutePage={this.props.onRoutePage} onReload={this.props.onReload} />
  }
}

/** An error's name and message; anything else that was thrown, as its string. */
const errorWords = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

/**
 * The screen promises nothing about a route. A save that fails is swallowed so that it never
 * interrupts editing, and a guest alone in a room holds its only copy: the sentence says how a
 * route is kept, not that this one is safe.
 */
function Crashed({ error, onRoutePage, onReload }: { error: unknown; onRoutePage: boolean; onReload?: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-sm text-ink-300">{t('crash.failed')}</p>
      {onRoutePage && <p className="mt-3 text-sm text-ink-400">{t('crash.route')}</p>}
      <ReloadButton onReload={onReload} />
      <p className="mt-4 text-sm">
        <Link to="/" className="text-gold-400 hover:underline">
          {t('dungeon.backHome')}
        </Link>
      </p>
      {/* The app reports its errors to nobody: these words are what a reader can pass on. */}
      <p className="mt-8 text-[11px] text-ink-500">{t('crash.detail')}</p>
      <p data-crash-detail className="mt-1 font-mono text-[11px] break-words text-ink-400">
        {errorWords(error)}
      </p>
    </div>
  )
}
