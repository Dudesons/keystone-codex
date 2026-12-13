// @vitest-environment jsdom
// ABOUTME: The app shell: that search is reachable from every page, by keyboard.
// ABOUTME: App was pure wiring until it mounted the palette; this is the test that follows.

import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { loadDungeon } from './lib/codex'
import { dungeonList, dungeonName } from './lib/data'
import { openEn } from './test/render'

afterEach(cleanup)

// The one dungeon these tests open, loaded up front: a first load can outlast a `findBy`'s one
// second while the whole suite runs at once. The briefing still waits for it through its own `use()`.
beforeAll(() => loadDungeon(dungeonList[0].slug, 'en'))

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
