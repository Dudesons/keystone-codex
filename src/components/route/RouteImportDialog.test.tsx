// ABOUTME: Tests the import list: rows grouped by dungeon, Replace only where a route matches, rows of
// ABOUTME: dungeons the codex lacks greyed, and the picks handed back.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dungeonList } from '../../lib/data'
import { emptyRoute, routeToLua } from '../../lib/mdt/route'
import { decodeRoutes, type IncomingRoute } from '../../lib/mdt/routeBatch'
import { encodeMdtString } from '../../lib/mdt/string'
import { renderEn, renderFr } from '../../test/render'
import RouteImportDialog, { type ImportRow } from './RouteImportDialog'

afterEach(cleanup)

const indexOf = (slug: string) => dungeonList.find((d) => d.slug === slug)!.mdtIndex
const incoming = (slug: string, name: string, uid?: string): IncomingRoute =>
  decodeRoutes(encodeMdtString(routeToLua({ ...emptyRoute(slug, indexOf(slug), name), ...(uid && { uid }) }))).routes[0]
const uncovered: IncomingRoute = { ...incoming('murder-row', 'Elsewhere'), slug: null, mdtIndex: 9999 }

const rows: ImportRow[] = [
  { route: incoming('altar-of-fangs', 'Tuesday', 'U'), match: { id: 'a', name: 'My Tuesday', uid: 'U' } },
  { route: incoming('murder-row', 'Wednesday'), match: null },
  { route: incoming('altar-of-fangs', 'Thursday'), match: null },
  { route: uncovered, match: null },
]

const open = (over: Partial<React.ComponentProps<typeof RouteImportDialog>> = {}, render = renderEn) => {
  const onImport = vi.fn()
  const onCancel = vi.fn()
  render(<RouteImportDialog rows={rows} batch onImport={onImport} onCancel={onCancel} {...over} />)
  return { onImport, onCancel }
}

describe('The import list', () => {
  it('is a dialog named for what it imports, with a summary', () => {
    open()
    expect(screen.getByRole('dialog', { name: 'Import routes' })).toBeDefined()
    expect(screen.getByText('This string holds 4 routes. Pick the ones to import.')).toBeDefined()
  })

  it('groups the routes by dungeon, in the order the string names them', () => {
    open()
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Altar of Fangs', 'Murder Row', 'MDT dungeon 9999'])
  })

  it('ticks every route the codex can import, and counts them on the button', () => {
    open()
    for (const name of ['Tuesday', 'Wednesday', 'Thursday']) {
      expect((screen.getByRole('checkbox', { name: new RegExp(`^${name}`) }) as HTMLInputElement).checked).toBe(true)
    }
    expect(screen.getByRole('button', { name: 'Import (3)' })).toBeDefined()
  })

  it('offers Replace only on a route that matches, unticked', () => {
    open()
    const replace = screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }) as HTMLInputElement
    expect(replace.checked).toBe(false)
    expect(replace.closest('label')!.getAttribute('title')).toBe(
      'Replaces your route “My Tuesday”. Unticked, the route is imported as a copy.',
    )
    expect(screen.getAllByRole('checkbox', { name: /^Replace/ })).toHaveLength(1)
  })

  it('greys a route of a dungeon the codex does not cover, and says why', () => {
    open()
    const box = screen.getByRole('checkbox', { name: /^Elsewhere/ }) as HTMLInputElement
    expect(box.checked).toBe(false)
    expect(box.disabled).toBe(true)
    expect(screen.getByText('This codex does not cover this dungeon.')).toBeDefined()
  })

  it('hands back the ticked routes, each saying whether it replaces its match', () => {
    const { onImport } = open()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Wednesday/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }))
    fireEvent.click(screen.getByRole('button', { name: 'Import (2)' }))
    expect(onImport).toHaveBeenCalledWith([
      { route: rows[0].route, overwrite: true },
      { route: rows[2].route, overwrite: false },
    ])
  })

  it('disables Replace on a route left out, and Import when nothing is ticked', () => {
    open()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Tuesday/ }))
    expect((screen.getByRole('checkbox', { name: 'Replace “My Tuesday”' }) as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: /^Wednesday/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /^Thursday/ }))
    expect((screen.getByRole('button', { name: 'Import (0)' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('focuses Import on opening', () => {
    open()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Import (3)' }))
  })

  it('cancels from its button, from Escape and from a press outside', () => {
    const { onCancel } = open()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(document.querySelector('[data-dialog-backdrop]')!)
    expect(onCancel).toHaveBeenCalledTimes(3)
  })

  it('says which dungeon a single route is for, and that the reader has it', () => {
    open({ rows: [rows[0]], batch: false })
    expect(screen.getByRole('dialog', { name: 'Import a route' })).toBeDefined()
    expect(screen.getByText('This route is for Altar of Fangs. You already have it as “My Tuesday”.')).toBeDefined()
  })

  it('speaks French', () => {
    open({}, renderFr)
    const dialog = screen.getByRole('dialog', { name: 'Importer des routes' })
    expect(within(dialog).getByText('Cette string contient 4 routes. Choisis celles à importer.')).toBeDefined()
    expect(within(dialog).getByRole('heading', { level: 3, name: 'Autel des crochets' })).toBeDefined()
    expect(within(dialog).getByRole('checkbox', { name: 'Remplacer « My Tuesday »' })).toBeDefined()
    expect(within(dialog).getByText('Donjon MDT 9999')).toBeDefined()
    expect(within(dialog).getByRole('button', { name: 'Importer (3)' })).toBeDefined()
  })
})
