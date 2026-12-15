// ABOUTME: Tests the map's text objects: their runs, their style, and what the pointer does to them.
// ABOUTME: jsdom lays nothing out, so a style is read here and its effect in e2e/text-objects.spec.ts.

// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { flushSync } from 'react-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { getDungeon, getSpell, iconUrl } from '../../lib/data'
import { MAP_SCALE } from '../../lib/geometry'
import type { MdtText, MdtTextStyle } from '../../lib/mdt/objects'
import { loadTextIcons } from '../../lib/textIcons'
import { FIRST_LOAD, openEn, openFr, renderEn, renderFr } from '../../test/render'
import TextLayer from './TextLayer'

afterEach(cleanup)

beforeAll(() => {
  // jsdom implements neither method, and a confirmed drag calls both.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

const DEFAULT_STYLE: MdtTextStyle = { color: 'ffffff', size: 12, align: 'left', background: false, rotation: 0 }

const text = (words: string, style: Partial<MdtTextStyle> = {}, id?: string): MdtText => ({
  kind: 'note',
  at: { x: 100, y: 200 },
  sublevel: 1,
  text: words,
  style: { ...DEFAULT_STYLE, ...style },
  ...(id ? { id } : {}),
})

const box = (index = 0) => screen.getByTestId(`map-text-${index}`)

describe('TextLayer — the style', () => {
  it('writes a text at its point, in its colour and at its size in map pixels', () => {
    renderEn(<TextLayer texts={[text('pull this pack', { color: 'ff3030', size: 16 })]} />)
    expect(box().textContent).toBe('pull this pack')
    expect(box().style.left).toBe('100px')
    expect(box().style.top).toBe('200px')
    expect(box().style.color).toBe('rgb(255, 48, 48)')
    expect(parseFloat(box().style.fontSize)).toBeCloseTo(16 * MAP_SCALE, 4)
  })

  it('gives a part of the text its own colour, and leaves the rest to the text', () => {
    renderEn(<TextLayer texts={[text('Kick |cff1eff00Bolt|r first\nthen stop')]} />)
    expect(box().textContent).toBe('Kick Bolt first\nthen stop')
    expect(screen.getByText('Bolt').style.color).toBe('rgb(30, 255, 0)')
    expect(box().querySelectorAll('span')).toHaveLength(3)
    expect([...box().querySelectorAll('span')].filter((s) => s.style.color)).toHaveLength(1)
  })

  it('draws a background only under a text that has one', () => {
    renderEn(<TextLayer texts={[text('with', { background: true }), text('without')]} />)
    expect(box(0).style.background).toContain('rgba(0, 0, 0, 0.6)')
    expect(box(1).style.background).toBe('')
    // MDT pads a text by 2 units, and by 3 when it has a background.
    expect(parseFloat(box(0).style.padding)).toBeCloseTo(3 * MAP_SCALE, 4)
    expect(parseFloat(box(1).style.padding)).toBeCloseTo(2 * MAP_SCALE, 4)
  })

  it.each([
    ['left', '0%', -2],
    ['center', '-50%', 0],
    ['right', '-100%', 2],
  ] as const)('hangs a text aligned %s by that side, its padding outside the point', (align, share, units) => {
    renderEn(<TextLayer texts={[text('words', { align })]} />)
    expect(box().style.textAlign).toBe(align)
    const [, percent, padding, up] = box().style.transform.match(
      /^translate\(calc\((-?[\d.]+%) \+ (-?[\d.]+)px\), (-?[\d.]+)px\)/,
    )!
    expect(percent).toBe(share)
    expect(Number(padding)).toBeCloseTo(units * MAP_SCALE, 4)
    expect(Number(up)).toBeCloseTo(-2 * MAP_SCALE, 4)
  })

  it('turns a text the other way from CSS, which turns clockwise', () => {
    renderEn(<TextLayer texts={[text('tilted', { rotation: 30 })]} />)
    expect(box().style.transform).toMatch(/rotate\(-30deg\)$/)
  })
})

describe('TextLayer — an emptied text', () => {
  it('is not drawn, and the others keep their index', () => {
    renderEn(<TextLayer texts={[text('', {}, 'a'), text('|cffff0000 |r', {}, 'b'), text('words', {}, 'c')]} />)
    expect(screen.queryByTestId('map-text-0')).toBeNull()
    expect(screen.queryByTestId('map-text-1')).toBeNull()
    expect(box(2).textContent).toBe('words')
  })

  it('keeps its frame while it is selected, with room to be seen', () => {
    renderEn(<TextLayer texts={[text('', {}, 'a')]} selectedId="a" />)
    expect(box().dataset.selected).toBe('true')
    expect(box().style.minWidth).toBe('1em')
    expect(box().style.minHeight).toBe('1em')
  })
})

describe('TextLayer — the pointer', () => {
  it('lets every press through when no tool can act on a text', () => {
    const { container } = renderEn(<TextLayer texts={[text('words', {}, 'a')]} />)
    expect(container.firstElementChild!.className).toContain('pointer-events-none')
    expect(box().tagName).toBe('DIV')
    expect(box().className).not.toContain('pointer-events-auto')
  })

  it('selects a text on a click, and marks the selected one', () => {
    const picked: string[] = []
    renderEn(
      <TextLayer
        texts={[text('one', {}, 'a'), text('two', {}, 'b')]}
        selectedId="b"
        onSelect={(id) => picked.push(id)}
        onMove={() => {}}
      />,
    )
    expect(box(0).className).toContain('pointer-events-auto')
    fireEvent.click(box(0))
    expect(picked).toEqual(['a'])
    expect(box(0).dataset.selected).toBeUndefined()
    expect(box(1).dataset.selected).toBe('true')
  })

  it('leaves a text with no id alone', () => {
    renderEn(<TextLayer texts={[text('words')]} selectedId={undefined} onSelect={() => {}} onMove={() => {}} />)
    expect(box().tagName).toBe('DIV')
    expect(box().dataset.selected).toBeUndefined()
  })

  it('moves a text by the hand’s travel in map pixels, and carries it meanwhile', () => {
    const moved: [string, { x: number; y: number }][] = []
    const picked: string[] = []
    renderEn(
      <TextLayer
        texts={[text('words', {}, 'a')]}
        scale={0.5}
        onSelect={(id) => picked.push(id)}
        onMove={(id, by) => moved.push([id, by])}
      />,
    )
    fireEvent.pointerDown(box(), { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerMove(box(), { clientX: 50, clientY: 30, pointerId: 1, buttons: 1 })
    expect(box().style.left).toBe('180px')
    expect(box().style.top).toBe('240px')
    fireEvent.pointerUp(box(), { clientX: 50, clientY: 30, pointerId: 1 })
    // The browser's own click after a drag: the text moved, and must not be selected by it too.
    fireEvent.click(box())
    expect(moved).toEqual([['a', { x: 80, y: 40 }]])
    expect(picked).toEqual([])
    expect(box().style.left).toBe('100px')
  })

  it('keeps a press to itself and reports its click under Erase, which gives no way to move', () => {
    // A press left to the map would start a pan that takes the pointer, and the click would never
    // reach the text.
    const presses: string[] = []
    const picked: string[] = []
    renderEn(
      <div onPointerDown={() => presses.push('map')}>
        <TextLayer texts={[text('words', {}, 'a')]} onSelect={(id) => picked.push(id)} />
      </div>,
    )
    fireEvent.pointerDown(box(), { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerUp(box(), { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.click(box())
    expect(presses).toEqual([])
    expect(picked).toEqual(['a'])
  })
})

describe('TextLayer — an icon tag while the table loads', () => {
  it('names the button it stands alone in, by the tag and then by the icon', async () => {
    // Meets the table unloaded, so it stands before every test that draws from it. The first render is
    // committed and read in one go: the table can arrive before an awaited `act` ends.
    await act(async () => {
      flushSync(() => {
        renderEn(<TextLayer texts={[text('{Mage}', {}, 'a')]} onSelect={() => {}} onMove={() => {}} />)
      })
      expect(screen.getByRole('button', { name: '{Mage}' })).toBe(box())
      expect(box().textContent).toBe('')
    })
    expect(await screen.findByRole('button', { name: 'Mage' }, FIRST_LOAD)).toBe(box())
  })
})

describe('TextLayer — the icon tags', () => {
  const SLUG = 'murder-row'
  beforeAll(async () => {
    await Promise.all([loadDungeon(SLUG, 'fr'), loadTextIcons()])
  })
  const icons = () => screen.getAllByRole('img').map((el) => el.getAttribute('aria-label'))

  it('draws a marker and a role in place of their tags, each with its name', () => {
    renderEn(<TextLayer texts={[text('{skull} then {tank}{healer}{dps}')]} />)
    expect(box().textContent).toBe(' then ')
    expect(icons()).toEqual(['Skull', 'Tank', 'Healer', 'Damage'])
    for (const icon of screen.getAllByRole('img')) {
      expect(icon.tagName).toBe('svg')
      expect([icon.style.width, icon.style.height, icon.style.verticalAlign]).toEqual(['1em', '1em', 'top'])
    }
  })

  it('draws a spell of the open dungeon from its own label', () => {
    const id = getDungeon(SLUG)!.enemies.flatMap((e) => e.spells).find((s) => getSpell(s.id))!.id
    const spell = getSpell(id)!
    renderEn(<TextLayer texts={[text(`kick {spell:${id}}`)]} />)
    expect(icons()).toEqual([spell.name])
    expect(screen.getByRole('img').style.backgroundImage).toContain(iconUrl(spell.icon))
  })

  it('names a spell of the open dungeon in the reader’s language', () => {
    const { id } = getDungeon(SLUG)!
      .enemies.flatMap((e) => e.spells)
      .find((s) => getSpell(s.id)?.icon && getSpell(s.id)!.name !== getSpell(s.id, 'fr')!.name)!
    renderFr(<TextLayer texts={[text(`{spell:${id}}`)]} />)
    expect(icons()).toEqual([getSpell(id, 'fr')!.name])
  })

  it('draws a spell, a class and a specialization from the table, zoomed as MDT crops them', async () => {
    await openEn(<TextLayer texts={[text('{spell:2825} {Warlock} {spec:253}')]} />)
    await screen.findByRole('img', { name: 'Bloodlust' })
    expect(icons()).toEqual(['Bloodlust', 'Warlock', 'Beast Mastery Hunter'])
    const warlock = screen.getByRole('img', { name: 'Warlock' })
    expect(warlock.style.backgroundImage).toContain(iconUrl('classicon_warlock'))
    // MDT's 120 % is of the game's 64 pixels, and our images are the 56 in their middle.
    expect(parseFloat(warlock.style.backgroundSize)).toBeCloseTo(105)
    expect([warlock.style.width, warlock.style.height, warlock.style.verticalAlign]).toEqual(['1em', '1em', 'top'])
  })

  it('names them in the reader’s language', async () => {
    await openFr(<TextLayer texts={[text('{skull} {dps} {warlock}')]} />)
    await screen.findByRole('img', { name: 'Démoniste' })
    expect(icons()).toEqual(['Crâne', 'Dégâts', 'Démoniste'])
  })

  it('leaves as written a tag it has no icon for, in the colour around it', async () => {
    await openEn(<TextLayer texts={[text('|cff1eff00{left}|r {icon:134400} {spell:1}')]} />)
    expect(await screen.findByText('{left}')).toBeTruthy()
    expect(box().textContent).toBe('{left} {icon:134400} {spell:1}')
    expect(screen.getByText('{left}').style.color).toBe('rgb(30, 255, 0)')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('leaves as written a spell of the open dungeon that has no icon', async () => {
    await loadDungeon('ruby-life-pools', 'en')
    expect(getSpell(181089)).toMatchObject({ name: 'Encounter Event', icon: null })
    await openEn(<TextLayer texts={[text('{spell:181089}')]} />)
    expect(box().textContent).toBe('{spell:181089}')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('draws a text that holds an icon alone', () => {
    renderEn(<TextLayer texts={[text('{skull}')]} />)
    expect(icons()).toEqual(['Skull'])
  })
})
