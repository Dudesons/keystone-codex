// ABOUTME: Tests a pull's menu: its entries, how it opens and closes, and the entry it reports.
// ABOUTME: Mounted alone, its open state held by a small harness the way the route panel holds it.

// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderEn, renderFr } from '../../test/render'
import PullMenu, { type PullMenuAction } from './PullMenu'

afterEach(cleanup)

/** Holds the open state as `RoutePanel` does, and records the entries chosen. */
function Harness({
  index,
  count,
  several,
  chosen,
}: {
  index: number
  count: number
  several: boolean
  chosen: PullMenuAction[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <p>Somewhere else</p>
      {/* Stops its presses the way the map's drawing surface does. */}
      <p onPointerDown={(e) => e.stopPropagation()}>A surface that keeps its presses</p>
      <PullMenu
        index={index}
        count={count}
        several={several}
        open={open}
        onOpenChange={setOpen}
        onAction={(a) => chosen.push(a)}
      />
    </div>
  )
}

const mount = (index = 1, count = 3, render: typeof renderEn = renderEn, several = false) => {
  const chosen: PullMenuAction[] = []
  render(<Harness index={index} count={count} several={several} chosen={chosen} />)
  return chosen
}

const toggle = () => screen.getByRole('button', { name: 'Pull actions' })
const menu = () => screen.getByTestId('pull-menu')
const entryNames = () => within(menu()).getAllByRole('button').map((b) => b.textContent)

describe('PullMenu', () => {
  it('stays closed until its button is pressed', () => {
    mount()
    expect(screen.queryByTestId('pull-menu')).toBeNull()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it("offers MDT's entries for a pull in the middle, in MDT's order", () => {
    mount(1, 3)
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge up', 'Merge down', 'Clear pull'])
  })

  it('offers no merge up on the first pull', () => {
    mount(0, 3)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge down', 'Clear pull'])
  })

  it('offers no merge down on the last pull', () => {
    mount(2, 3)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge up', 'Clear pull'])
  })

  it('offers no merge at all on a route of one pull', () => {
    mount(0, 1)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Clear pull'])
  })

  it('reports each entry under its own name, and closes once one is chosen', () => {
    const chosen = mount(1, 3)
    const labels = ['Insert before', 'Insert after', 'Merge up', 'Merge down', 'Clear pull']
    for (const label of labels) {
      fireEvent.click(toggle())
      fireEvent.click(within(menu()).getByRole('button', { name: label }))
      expect(screen.queryByTestId('pull-menu')).toBeNull()
    }
    expect(chosen).toEqual(['insertBefore', 'insertAfter', 'mergeUp', 'mergeDown', 'clear'])
  })

  it('closes when its button is pressed again', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('puts focus on its first entry when it opens', () => {
    mount()
    fireEvent.click(toggle())
    expect(document.activeElement).toBe(within(menu()).getByRole('button', { name: 'Insert before' }))
  })

  it('closes on Escape, and gives focus back to its button', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.keyDown(within(menu()).getByRole('button', { name: 'Insert before' }), { key: 'Escape' })
    expect(screen.queryByTestId('pull-menu')).toBeNull()
    expect(document.activeElement).toBe(toggle())
  })

  it('keeps its Escape from the page, whose own Escape drops the map tool', () => {
    const reached: string[] = []
    const listen = (e: KeyboardEvent) => reached.push(e.key)
    document.addEventListener('keydown', listen)
    try {
      mount()
      // The control: the same listener hears an Escape pressed while the menu is closed, so an
      // empty list below means the menu stopped it, not that nothing was dispatched.
      fireEvent.keyDown(toggle(), { key: 'Escape' })
      expect(reached).toEqual(['Escape'])
      reached.length = 0

      fireEvent.click(toggle())
      fireEvent.keyDown(within(menu()).getByRole('button', { name: 'Insert before' }), { key: 'Escape' })
    } finally {
      document.removeEventListener('keydown', listen)
    }
    expect(reached).toEqual([])
  })

  it('closes on a press outside it', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.pointerDown(screen.getByText('Somewhere else'))
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('closes on a press outside it that stops the event from travelling on', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.pointerDown(screen.getByText('A surface that keeps its presses'))
    expect(screen.queryByTestId('pull-menu')).toBeNull()
  })

  it('gives focus back to its button once an entry is chosen', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.click(within(menu()).getByRole('button', { name: 'Insert after' }))
    expect(document.activeElement).toBe(toggle())
  })

  it('stays open on a press inside it', () => {
    mount()
    fireEvent.click(toggle())
    fireEvent.pointerDown(within(menu()).getByRole('button', { name: 'Merge up' }))
    expect(screen.queryByTestId('pull-menu')).not.toBeNull()
  })

  it('speaks French', () => {
    mount(1, 3, renderFr)
    fireEvent.click(screen.getByRole('button', { name: 'Actions du pull' }))
    expect(entryNames()).toEqual([
      'Insérer avant',
      'Insérer après',
      'Fusionner vers le haut',
      'Fusionner vers le bas',
      'Effacer le pull',
    ])
  })

  it('offers, for several pulls, MDT’s shorter list, wherever the pull sits', () => {
    mount(0, 3, renderEn, true)
    fireEvent.click(toggle())
    expect(entryNames()).toEqual(['Insert before', 'Insert after', 'Merge', 'Clear pulls', 'Delete'])
  })

  it('reports each entry of the list for several pulls under its own name', () => {
    const chosen = mount(1, 3, renderEn, true)
    for (const label of ['Insert before', 'Insert after', 'Merge', 'Clear pulls', 'Delete']) {
      fireEvent.click(toggle())
      fireEvent.click(within(menu()).getByRole('button', { name: label }))
    }
    expect(chosen).toEqual(['insertBefore', 'insertAfter', 'merge', 'clear', 'delete'])
  })

  it('names the list for several pulls as MDT does in French', () => {
    mount(1, 3, renderFr, true)
    fireEvent.click(screen.getByRole('button', { name: 'Actions du pull' }))
    expect(entryNames()).toEqual(['Insérer avant', 'Insérer après', 'Fusionner', 'Effacer les pulls', 'Supprimer'])
  })
})
