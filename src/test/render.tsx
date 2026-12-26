// ABOUTME: Renders a component in a chosen language, since every one of them reads the locale.
// ABOUTME: A caller's own wrapper is nested inside the provider rather than replacing it.

/**
 * Rendering a component in a chosen language.
 *
 * Every component that displays text reads the locale from `LocaleProvider`, so a bare
 * `render()` throws. Going through here also forces each test to state which language it is
 * asserting, instead of depending on what the environment happens to detect.
 *
 * The reader's pick of tags is provided here too, as `main.tsx` provides it: a test sets a pick by
 * writing `keystone-tags` to `localStorage` before it renders, and clears the storage after.
 */

import type { ReactElement, ReactNode } from 'react'
import { act, render, type RenderOptions } from '@testing-library/react'
import { LocaleProvider } from '../lib/i18n/context'
import { TagPickProvider } from '../lib/tagPick'
import type { Locale } from '../lib/i18n/locales'

/**
 * A caller's own `wrapper` (a router, typically) is nested inside the provider rather than
 * replacing it — overwriting it would silently drop the router and fail far from the cause.
 */
export function renderIn(locale: Locale, ui: ReactElement, options?: RenderOptions) {
  const Inner = options?.wrapper
  return render(ui, {
    ...options,
    wrapper: ({ children }: { children: ReactNode }) => (
      <LocaleProvider initialLocale={locale}>
        <TagPickProvider>{Inner ? <Inner>{children}</Inner> : children}</TagPickProvider>
      </LocaleProvider>
    ),
  })
}

/** The default language, and therefore the one most assertions are written against. */
export const renderEn = (ui: ReactElement, options?: RenderOptions) => renderIn('en', ui, options)

export const renderFr = (ui: ReactElement, options?: RenderOptions) => renderIn('fr', ui, options)

/**
 * Renders a page that suspends while its dungeon loads. It can resolve before the page is on
 * screen: follow it with a `findBy` query for the first thing the page shows.
 *
 * `render` alone runs in a synchronous `act`, and a component that suspends there leaves its retry
 * queued in an `act` scope that has already closed: React never takes it up, and the page never
 * appears. Awaiting the `act` lets React empty that queue, so the retry goes to its own scheduler
 * and runs once the load settles.
 */
export const openIn = (locale: Locale, ui: ReactElement, options?: RenderOptions) =>
  act(async () => renderIn(locale, ui, options))

export const openEn = (ui: ReactElement, options?: RenderOptions) => openIn('en', ui, options)

export const openFr = (ui: ReactElement, options?: RenderOptions) => openIn('fr', ui, options)

/**
 * How long a `findBy` waits for a chunk a test loads for the first time on purpose, to see what
 * shows while it loads. The default second suffices for a file run alone, but not reliably while
 * the whole suite runs at once. Kept below a test's own five seconds, so a load that never comes
 * fails on the query rather than on the clock.
 */
export const FIRST_LOAD = { timeout: 4000 }
