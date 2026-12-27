// ABOUTME: Tests the boundary above every page: whatever a page throws in render shows a screen with a way out.
// ABOUTME: Pages are stood in for by a component that throws; every test checks the line React logs for it.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { CodexLoadError } from '../lib/codex'
import { renderEn, renderFr } from '../test/render'
import { reporting } from '../test/reporting'
import CrashBoundary from './CrashBoundary'
import LoadBoundary from './LoadBoundary'

afterEach(cleanup)

function Throws({ error }: { error: unknown }): never {
  throw error
}

/** The screen links to the home page, so it needs a router around it, as `main.tsx` gives it. */
const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

describe('CrashBoundary', () => {
  it('shows what broke and offers a reload', () => {
    const error = new TypeError('pulls is not iterable')
    reporting(error, () => {
      let reloads = 0
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => reloads++}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Something broke while showing this page. That is a bug in the codex.')
      expect(alert.textContent).toContain('If it happens again, pass this on:')
      expect(alert.querySelector('[data-crash-detail]')!.textContent).toBe('TypeError: pulls is not iterable')
      fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
      expect(reloads).toBe(1)
    })
  })

  it('says where a route is kept on a route page', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs/route" onRoutePage onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').textContent).toContain(
        'A route of yours is saved in this browser as you edit it. A session’s route stays with those still in it: reload, then join them again.',
      )
    })
  })

  it('says nothing of a route on any other page', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').textContent).not.toContain('A route of yours')
    })
  })

  it('shows a thrown value that is no Error as its string', () => {
    const thrown = 'out of pulls'
    reporting(thrown, () => {
      renderEn(
        <CrashBoundary resetKey="/" onRoutePage={false} onReload={() => {}}>
          <Throws error={thrown} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('alert').querySelector('[data-crash-detail]')!.textContent).toBe('out of pulls')
    })
  })

  it('links to the home page, for a page that throws on every load', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/')
    })
  })

  it('says all of it in French', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderFr(
        <CrashBoundary resetKey="/d/altar-of-fangs/route" onRoutePage onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Quelque chose a cassé pendant l’affichage de cette page. C’est un bug du codex.')
      expect(alert.textContent).toContain(
        'Une route à toi est enregistrée dans ce navigateur au fil de tes modifications. Celle d’une session reste chez ceux qui y sont encore : recharge, puis rejoins-les.',
      )
      expect(alert.textContent).toContain('Si cela se reproduit, transmets ceci :')
      expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy()
      expect(screen.getByRole('link', { name: 'Retour à l’accueil' })).toBeTruthy()
    })
  })

  it('clears when the address changes', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      const { rerender } = renderEn(
        <CrashBoundary resetKey="/d/altar-of-fangs" onRoutePage={false} onReload={() => {}}>
          <Throws error={error} />
        </CrashBoundary>,
        inRouter,
      )
      rerender(
        <CrashBoundary resetKey="/" onRoutePage={false} onReload={() => {}}>
          <p>the next page</p>
        </CrashBoundary>,
      )
      expect(screen.getByText('the next page')).toBeTruthy()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

describe('CrashBoundary above LoadBoundary, as the app stacks them', () => {
  it('leaves a load failure to the boundary below it', () => {
    const error = new CodexLoadError('kings-rest')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/kings-rest" onRoutePage={false} onReload={() => {}}>
          <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
            <Throws error={error} />
          </LoadBoundary>
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('A new version may have been published')
      expect(alert.textContent).not.toContain('Something broke')
    })
  })

  it('takes what the boundary below it lets through', () => {
    const error = new Error('a bug')
    reporting(error, () => {
      renderEn(
        <CrashBoundary resetKey="/d/kings-rest" onRoutePage={false} onReload={() => {}}>
          <LoadBoundary resetKey="/d/kings-rest" onReload={() => {}}>
            <Throws error={error} />
          </LoadBoundary>
        </CrashBoundary>,
        inRouter,
      )
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('Something broke while showing this page')
      expect(alert.querySelector('[data-crash-detail]')!.textContent).toBe('Error: a bug')
    })
  })
})
