// ABOUTME: Tests the export list: routes grouped by dungeon, the open route ticked, a dungeon's checkbox
// ABOUTME: ticking or clearing its routes, and the ticked routes handed back in the list's order.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dungeonList } from '../../lib/data'
import { emptyRoute, routeToLua } from '../../lib/mdt/route'
import type { ShareableRoute } from '../../lib/mdt/routeStore'
import { encodeMdtString } from '../../lib/mdt/string'
import { renderEn, renderFr } from '../../test/render'
import RouteExportDialog, { type ExportGroup } from './RouteExportDialog'

afterEach(cleanup)

const indexOf = (slug: string) => dungeonList.find((d) => d.slug === slug)!.mdtIndex
/** A stored route as `shareableRoutes` hands it over; its string is a real one, passed through untouched. */
const stored = (slug: string, id: string, name: string, pulls: number): ShareableRoute => ({
  id,
  name,
  pulls,
  mdt: encodeMdtString(routeToLua(emptyRoute(slug, indexOf(slug), name))),
})

const groups: ExportGroup[] = [
  {
    slug: 'altar-of-fangs',
    routes: [stored('altar-of-fangs', 'a', 'Tuesday', 3), stored('altar-of-fangs', 'b', 'Thursday', 1)],
  },
  { slug: 'murder-row', routes: [stored('murder-row', 'c', 'Wednesday', 2)] },
]
const [tuesday, thursday] = groups[0].routes
const [wednesday] = groups[1].routes

const open = (over: Partial<React.ComponentProps<typeof RouteExportDialog>> = {}, render = renderEn) => {
  const onCopy = vi.fn()
  const onCancel = vi.fn()
  render(
    <RouteExportDialog
      groups={groups}
      startTicked={{ slug: 'altar-of-fangs', id: 'a' }}
      onCopy={onCopy}
      onCancel={onCancel}
      {...over}
    />,
  )
  return { onCopy, onCancel }
}
const box = (name: string | RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement

describe('The export list', () => {
  it('is a dialog named for what it does, with a summary', () => {
    open()
    expect(screen.getByRole('dialog', { name: 'Copy several routes' })).toBeDefined()
    expect(screen.getByText('Tick the routes to put in one MDT string. MDT imports them all at once.')).toBeDefined()
  })

  it('groups the routes by dungeon, in the order given, each counting its ticked routes', () => {
    open()
    expect(box('Altar of Fangs (1/2)')).toBeDefined()
    expect(box('Murder Row (0/1)')).toBeDefined()
    expect(box(/^Tuesday · 3 pulls$/)).toBeDefined()
    expect(box(/^Thursday · 1 pull$/)).toBeDefined()
  })

  it('starts with the open route ticked, counted on Copy, which has the focus', () => {
    open()
    expect(box(/^Tuesday/).checked).toBe(true)
    expect(box(/^Thursday/).checked).toBe(false)
    expect(box(/^Wednesday/).checked).toBe(false)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy (1)' }))
  })

  it('starts with nothing ticked when no route is the reader’s own, Copy disabled and the focus on Cancel', () => {
    open({ startTicked: null })
    expect(box(/^Tuesday/).checked).toBe(false)
    expect((screen.getByRole('button', { name: 'Copy (0)' }) as HTMLButtonElement).disabled).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
  })

  it('ignores a route to start ticked that the list does not show', () => {
    open({ startTicked: { slug: 'altar-of-fangs', id: 'gone' } })
    expect(screen.getByRole('button', { name: 'Copy (0)' })).toBeDefined()
  })

  it('ticks every route of a dungeon from its checkbox, then clears them all', () => {
    open()
    fireEvent.click(box('Altar of Fangs (1/2)'))
    expect(box('Altar of Fangs (2/2)').checked).toBe(true)
    expect(box(/^Thursday/).checked).toBe(true)
    fireEvent.click(box('Altar of Fangs (2/2)'))
    expect(box('Altar of Fangs (0/2)').checked).toBe(false)
    expect(box(/^Tuesday/).checked).toBe(false)
  })

  it('hands back the ticked routes in the list’s order, each with its dungeon, whatever order they were ticked in', () => {
    const { onCopy } = open()
    fireEvent.click(box(/^Wednesday/))
    fireEvent.click(box(/^Thursday/))
    fireEvent.click(screen.getByRole('button', { name: 'Copy (3)' }))
    expect(onCopy).toHaveBeenCalledWith([
      { ...tuesday, slug: 'altar-of-fangs' },
      { ...thursday, slug: 'altar-of-fangs' },
      { ...wednesday, slug: 'murder-row' },
    ])
  })

  it('says so when there is nothing to share, and offers only Cancel', () => {
    const { onCancel } = open({ groups: [], startTicked: null })
    expect(
      screen.getByText('You have no route to share in this season yet: a route needs an enemy in a pull, or a drawing.'),
    ).toBeDefined()
    expect(screen.queryByRole('button', { name: /^Copy/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('cancels on Escape without copying', () => {
    const { onCopy, onCancel } = open()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onCopy).not.toHaveBeenCalled()
  })

  it('speaks French to a French reader', () => {
    open({}, renderFr)
    expect(screen.getByRole('dialog', { name: 'Copier plusieurs routes' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Copier (1)' })).toBeDefined()
    expect(box(/^Tuesday · 3 pulls$/)).toBeDefined()
  })
})
