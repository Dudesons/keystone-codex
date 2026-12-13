// ABOUTME: Tests the boundary around every page: a load failure offers a reload, any other error goes on up.
// ABOUTME: Pages are stood in for by a component that throws, since the failure under test is the network's.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { Component, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodexLoadError } from '../lib/codex'
import { renderEn, renderFr } from '../test/render'
import LoadBoundary from './LoadBoundary'

afterEach(cleanup)

function Throws({ error }: { error: unknown }): never {
  throw error
}

/** Stands for whatever sits above the boundary, to see what it lets through. */
class Above extends Component<{ children: ReactNode }, { caught?: Error }> {
  state: { caught?: Error } = {}
  static getDerivedStateFromError(caught: Error) {
    return { caught }
  }
  render() {
    return this.state.caught ? <p>above: {this.state.caught.message}</p> : this.props.children
  }
}

/**
 * Runs `body` with `console.error` silenced, and checks that React reported `error` there: it
 * logs every error a boundary catches, so that line is expected. Restored even when the body
 * fails, so a later test's errors are never hidden.
 */
function reporting(error: Error, body: () => void) {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    body()
    expect(logged.mock.calls.flat()).toContain(error)
  } finally {
    logged.mockRestore()
  }
}

describe('LoadBoundary', () => {
  it('offers a reload when a page would not load', () => {
    const error = new CodexLoadError('kings-rest')
    reporting(error, () => {
      let reloads = 0
      renderEn(
        <LoadBoundary resetKey="/d/kings-rest" onReload={() => reloads++}>
          <Throws error={error} />
        </LoadBoundary>,
      )
      expect(screen.getByRole('alert').textContent).toContain('A new version may have been published')
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reloads).toBe(1)
    })
  })

  it('says so in French', () => {
    const error = new CodexLoadError('kings-rest')
    reporting(error, () => {
      renderFr(
        <LoadBoundary resetKey="/" onReload={() => {}}>
          <Throws error={error} />
        </LoadBoundary>,
      )
      expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy()
    })
  })

  it('lets any other error through, to whatever is above it', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <Above>
          <LoadBoundary resetKey="/">
            <Throws error={error} />
          </LoadBoundary>
        </Above>,
      )
      expect(screen.getByText('above: a bug')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull()
    })
  })

  it('clears a failure when the address changes', () => {
    const error = new CodexLoadError('kings-rest')
    reporting(error, () => {
      const { rerender } = renderEn(
        <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
          <Throws error={error} />
        </LoadBoundary>,
      )
      rerender(
        <LoadBoundary resetKey="/" onReload={() => {}}>
          <p>the next page</p>
        </LoadBoundary>,
      )
      expect(screen.getByText('the next page')).toBeTruthy()
    })
  })
})
