// ABOUTME: Tests the route list beside the route's name: its entries and actions, the question
// ABOUTME: Delete asks first, closing it, and that a session freezes it.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderEn, renderFr } from '../../test/render'
import RouteSwitcher from './RouteSwitcher'

afterEach(cleanup)

const entries = [
  { id: 'a', name: 'Fortified' },
  { id: 'b', name: 'Tyrannical' },
]

const mount = (over: Partial<React.ComponentProps<typeof RouteSwitcher>> = {}, render: typeof renderEn = renderEn) => {
  const calls = { open: vi.fn(), create: vi.fn(), duplicate: vi.fn(), remove: vi.fn() }
  render(
    <RouteSwitcher
      entries={entries}
      current="b"
      locked={false}
      onOpenRoute={calls.open}
      onCreate={calls.create}
      onDuplicate={calls.duplicate}
      onRemove={calls.remove}
      {...over}
    />,
  )
  return calls
}

const toggle = () => screen.getByRole('button', { name: 'Routes' })
const list = () => screen.getByTestId('route-list')
const openList = () => fireEvent.click(toggle())

describe('The button', () => {
  it('counts the routes', () => {
    mount()
    expect(toggle().textContent).toContain('2')
  })

  it('opens the list, and says so', () => {
    mount()
    expect(screen.queryByTestId('route-list')).toBeNull()
    openList()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(list()).toBeDefined()
  })

  it('is disabled during a session, saying why', () => {
    mount({ locked: true })
    expect((toggle() as HTMLButtonElement).disabled).toBe(true)
    expect(toggle().getAttribute('title')).toBe('Leave the session to change route')
  })
})

describe('The list', () => {
  it('names every route and marks the current one', () => {
    mount()
    openList()
    expect(within(list()).getByRole('button', { name: 'Tyrannical' }).getAttribute('aria-current')).toBe('true')
    expect(within(list()).getByRole('button', { name: 'Fortified' }).getAttribute('aria-current')).toBeNull()
  })

  it('puts focus on its first entry when it opens', () => {
    mount()
    openList()
    expect(document.activeElement).toBe(within(list()).getByRole('button', { name: 'Fortified' }))
  })

  it('opens the route chosen, and closes', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Fortified' }))
    expect(calls.open).toHaveBeenCalledWith('a')
    expect(screen.queryByTestId('route-list')).toBeNull()
  })

  it('only closes when the route chosen is the one already open', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Tyrannical' }))
    expect(calls.open).not.toHaveBeenCalled()
    expect(screen.queryByTestId('route-list')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('starts a new route', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: '+ New route' }))
    expect(calls.create).toHaveBeenCalledOnce()
  })

  it('duplicates the route open', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Duplicate' }))
    expect(calls.duplicate).toHaveBeenCalledOnce()
  })

  it('closes on Escape, handing focus back to its button', () => {
    mount()
    openList()
    fireEvent.keyDown(list(), { key: 'Escape' })
    expect(screen.queryByTestId('route-list')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('closes on a press outside it', () => {
    mount()
    openList()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByTestId('route-list')).toBeNull()
  })
})

describe('Deleting', () => {
  it('asks first, naming the route, and deletes on the answer', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    expect(within(list()).getByText('Delete “Tyrannical”?')).toBeDefined()
    expect(calls.remove).not.toHaveBeenCalled()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete' }))
    expect(calls.remove).toHaveBeenCalledOnce()
  })

  it('puts focus on Cancel when it asks, so Enter deletes nothing', () => {
    mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    expect(document.activeElement).toBe(within(list()).getByRole('button', { name: 'Cancel' }))
  })

  it('deletes nothing when the question is cancelled', () => {
    const calls = mount()
    openList()
    fireEvent.click(within(list()).getByRole('button', { name: 'Delete…' }))
    fireEvent.click(within(list()).getByRole('button', { name: 'Cancel' }))
    expect(calls.remove).not.toHaveBeenCalled()
    expect(screen.queryByTestId('route-list')).toBeNull()
  })

  it('is disabled with one route left', () => {
    mount({ entries: [entries[0]], current: 'a' })
    openList()
    expect((within(list()).getByRole('button', { name: 'Delete…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('A session', () => {
  const switcher = (locked: boolean) => (
    <RouteSwitcher
      entries={entries}
      current="b"
      locked={locked}
      onOpenRoute={() => {}}
      onCreate={() => {}}
      onDuplicate={() => {}}
      onRemove={() => {}}
    />
  )

  it('closes the list it finds open, and does not bring it back when it ends', () => {
    const { rerender } = renderEn(switcher(false))
    openList()
    rerender(switcher(true))
    expect(screen.queryByTestId('route-list')).toBeNull()
    rerender(switcher(false))
    expect(screen.queryByTestId('route-list')).toBeNull()
  })
})

describe('In French', () => {
  it('speaks French, the route names left as they are', () => {
    mount({}, renderFr)
    openList()
    expect(within(list()).getByRole('button', { name: '+ Nouvelle route' })).toBeDefined()
    fireEvent.click(within(list()).getByRole('button', { name: 'Supprimer…' }))
    expect(within(list()).getByText('Supprimer « Tyrannical » ?')).toBeDefined()
  })
})
