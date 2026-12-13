// ABOUTME: Catches a page whose code or data would not load, and offers a reload instead of a blank screen.
// ABOUTME: Only a CodexLoadError stops here; any other error is a bug, and goes on up as it is.

import { Component, type ReactNode } from 'react'
import { CodexLoadError } from '../lib/codex'
import { useI18n } from '../lib/i18n/context'

interface Props {
  /** The page's address: a new one clears a failure, so the reader can leave the page that failed. */
  resetKey: string
  /** What the button does. Reloads the window unless a test hands it a recorder. */
  onReload?: () => void
  children: ReactNode
}

interface State {
  failed: boolean
  error: unknown
}

export default class LoadBoundary extends Component<Props, State> {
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
    if (!(this.state.error instanceof CodexLoadError)) throw this.state.error
    return <LoadFailed onReload={this.props.onReload ?? (() => window.location.reload())} />
  }
}

function LoadFailed({ onReload }: { onReload: () => void }) {
  const { t } = useI18n()
  return (
    <div role="alert" className="mx-auto max-w-md px-6 py-16 text-center">
      <p className="text-sm text-ink-300">{t('load.failed')}</p>
      <button
        onClick={onReload}
        className="mt-4 rounded border border-gold-500/60 bg-gold-500/10 px-3 py-1.5 text-xs font-semibold text-gold-400 hover:bg-gold-500/20"
      >
        {t('load.reload')}
      </button>
    </div>
  )
}
