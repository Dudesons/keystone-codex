// @vitest-environment jsdom
// ABOUTME: The app shell: that search is reachable from every page, by keyboard, and that the
// ABOUTME: pages that need no map give the tab their title. A dungeon page's is tested with it.

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { loadDungeon } from './lib/codex'
import { dungeonList, dungeonName } from './lib/data'
import { fr } from './lib/i18n/fr'
import { FIRST_LOAD, openEn, openFr } from './test/render'

afterEach(cleanup)

// The one dungeon these tests open, loaded up front: a first load can outlast a `findBy`'s one
// second while the whole suite runs at once. The briefing still waits for it through its own `use()`.
// In French too, for the one test that reads a title in that language.
beforeAll(() => Promise.all([loadDungeon(dungeonList[0].slug, 'en'), loadDungeon(dungeonList[0].slug, 'fr')]))

/** A dungeon's briefing waits for its dungeon, so every mount is awaited; the home page loads nothing. */
const mountAt = (path: string) =>
  openEn(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

/** The home page, once on screen: the first thing a test waits for, before it presses a key. */
const home = async () => {
  await mountAt('/')
  await screen.findByRole('heading', { level: 1 })
}

/** The binding lives on `document`, so that is where a command has to arrive. */
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document, { key, ...init })

describe('Reaching search from the keyboard', () => {
  it('opens on Ctrl+K from the home page', async () => {
    await home()
    press('k', { ctrlKey: true })
    expect(await screen.findByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })

  it('opens on Cmd+K, for the same reason', async () => {
    await home()
    press('k', { metaKey: true })
    expect(await screen.findByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })

  it('opens on a bare slash', async () => {
    await home()
    press('/')
    expect(await screen.findByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })

  it('leaves a slash typed into a text field alone', async () => {
    // The route panel holds a name field and a room-code field. A slash typed into either is a
    // slash, and this is the case that will actually happen.
    await home()
    const field = document.createElement('input')
    document.body.appendChild(field)
    fireEvent.keyDown(field, { key: '/' })
    expect(screen.queryByRole('combobox', { name: 'Search mobs and spells' })).toBeNull()
    field.remove()
  })

  it('leaves a slash typed into a textarea alone too', async () => {
    await home()
    const area = document.createElement('textarea')
    document.body.appendChild(area)
    fireEvent.keyDown(area, { key: '/' })
    expect(screen.queryByRole('combobox', { name: 'Search mobs and spells' })).toBeNull()
    area.remove()
  })

  it('is reachable from inside a dungeon too', async () => {
    await mountAt(`/d/${dungeonList[0].slug}`)
    // The briefing first, so the key reaches a dungeon's page and not its loading line.
    expect(await screen.findByRole('heading', { name: dungeonName(dungeonList[0].slug, 'en') })).toBeDefined()
    press('k', { ctrlKey: true })
    expect(screen.getByRole('combobox', { name: 'Search mobs and spells' })).toBeDefined()
  })

  it('ignores a bare k, which is a letter people type', async () => {
    await home()
    press('k')
    expect(screen.queryByRole('combobox', { name: 'Search mobs and spells' })).toBeNull()
  })
})

describe('The title of each page', () => {
  const SLUG = dungeonList[0].slug

  // jsdom keeps one document for the whole file: a title left by an earlier test would answer for this one.
  beforeEach(() => {
    document.title = 'a title from before'
  })

  it('is the site’s name on the home page', async () => {
    await home()
    expect(document.title).toBe('Keystone Codex')
  })

  it('names the tips', async () => {
    await mountAt('/tips')
    // The tips wait for every dungeon of the season: a first load, on purpose.
    await waitFor(() => expect(document.title).toBe('Tips — Keystone Codex'), FIRST_LOAD)
  })

  it('names a dungeon and its Overview', async () => {
    await mountAt(`/d/${SLUG}`)
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Overview — Keystone Codex`))
  })

  it('names them in the reader’s language', async () => {
    await openFr(
      <MemoryRouter initialEntries={[`/d/${SLUG}`]}>
        <App />
      </MemoryRouter>,
    )
    await waitFor(() =>
      expect(document.title).toBe(`${dungeonName(SLUG, 'fr')} · ${fr['tab.overview']} — Keystone Codex`),
    )
  })

  it('falls back to the site’s name for a dungeon that does not exist', async () => {
    await mountAt('/d/no-such-dungeon')
    await waitFor(() => expect(document.title).toBe('Keystone Codex'))
  })

  it('falls back to the site’s name for an address the route table sends home', async () => {
    await mountAt('/nowhere')
    await screen.findByRole('heading', { level: 1 })
    expect(document.title).toBe('Keystone Codex')
  })

  it('follows the reader from a dungeon back to the home page', async () => {
    await mountAt(`/d/${SLUG}`)
    await waitFor(() => expect(document.title).toBe(`${dungeonName(SLUG, 'en')} · Overview — Keystone Codex`))
    // The header's arrow leads home, to the dungeon's own season, as a reader would go.
    fireEvent.click(screen.getByRole('link', { name: '←' }))
    await waitFor(() => expect(document.title).toBe('Keystone Codex'))
  })
})
