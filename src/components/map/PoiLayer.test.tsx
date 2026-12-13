// ABOUTME: Tests the map's markers: items, the entrance and the other landmarks, the door left off the map, the tooltip's text.
// ABOUTME: jsdom lays out at zero, so this asserts structure and labels rather than geometry.

// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadDungeon } from '../../lib/codex'
import { getLookup, getSpell, iconUrl } from '../../lib/data'
import type { Poi } from '../../lib/types'
import { renderEn, renderFr } from '../../test/render'
import PoiLayer, { PoiTooltip } from './PoiLayer'

afterEach(cleanup)

// Awaited here rather than in a beforeAll: Murder Row's points below are read while the file is
// collected.
await Promise.all(
  ['murder-row', 'iron-docks', 'uldaman-legacy-of-tyr', 'the-underrot', 'magisters-terrace', 'maisara-caverns', 'den-of-nalorakk'].flatMap(
    (slug) => [loadDungeon(slug, 'en'), loadDungeon(slug, 'fr')],
  ),
)

/**
 * Murder Row's points are real and cover both kinds of item: ones that point at a spell and ones
 * that point at none, beside its entrance. It has no door to another floor, so every point is drawn.
 */
const pois = getLookup('murder-row')!.dungeon.pois

/** These layers are `<g>` elements: mounted bare, their children would not be in an svg tree. */
const svg = ({ children }: { children: ReactNode }) => <svg>{children}</svg>

describe('PoiLayer', () => {
  it('draws one marker per point of interest', () => {
    renderEn(<PoiLayer pois={pois} onHover={() => {}} />, { wrapper: svg })
    expect(screen.getAllByTestId(/^poi-/)).toHaveLength(pois.length)
  })

  it('reports the marker under the pointer, and its leaving', () => {
    const onHover = vi.fn()
    renderEn(<PoiLayer pois={pois} onHover={onHover} />, { wrapper: svg })
    const marker = screen.getByTestId('poi-1')
    fireEvent.mouseEnter(marker)
    expect(onHover).toHaveBeenLastCalledWith(1)
    fireEvent.mouseLeave(marker)
    expect(onHover).toHaveBeenLastCalledWith(null)
  })

  it('names the marker in the requested locale, not always English', () => {
    const item = pois.find((p) => p.info?.spellId)!
    const spellEn = getSpell(item.info!.spellId!, 'en')!
    const spellFr = getSpell(item.info!.spellId!, 'fr')!
    expect(spellFr.name).not.toBe(spellEn.name) // otherwise this proves nothing

    const { container } = renderFr(<PoiLayer pois={[item]} onHover={() => {}} />, { wrapper: svg })
    expect(container.querySelector('title')!.textContent).toBe(spellFr.name)
  })
})

describe('PoiTooltip', () => {
  it('names the spell an item points at', () => {
    const item = pois.find((p) => p.info?.spellId)!
    const spell = getSpell(item.info!.spellId!, 'en')
    renderEn(<PoiTooltip poi={item} />)
    // An unresolved spell is rendered with its raw id, by design — assert whichever is true.
    expect(screen.getByText(spell ? spell.name : String(item.info!.spellId))).toBeTruthy()
  })

  it('names an entrance, which points at no spell', () => {
    const entrance: Poi = { type: 'dungeonEntrance', x: 0, y: -1, sublevel: 1, sizeMult: 1.5 }
    renderEn(<PoiTooltip poi={entrance} />)
    expect(screen.getByText('Dungeon entrance')).toBeTruthy()
  })
})

/** The real points of one dungeon of each kind. */
const poisOf = (slug: string) => getLookup(slug)!.dungeon.pois
const firstOf = (slug: string, type: string) => poisOf(slug).find((p) => p.type === type)!

/** The glyph and the name a lone marker is drawn with. */
const drawn = (container: HTMLElement) => ({
  glyph: container.querySelector('text')?.textContent,
  name: container.querySelector('title')!.textContent,
})

describe('PoiLayer, on the points Season 3 brings', () => {
  it('draws a graveyard as a cross, named in English', () => {
    const { container } = renderEn(<PoiLayer pois={[firstOf('iron-docks', 'graveyard')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '✝', name: 'Graveyard' })
  })

  it('names a graveyard in French for a French reader', () => {
    const { container } = renderFr(<PoiLayer pois={[firstOf('uldaman-legacy-of-tyr', 'graveyard')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '✝', name: 'Cimetière' })
  })

  it('draws a shortcut as a chevron, in both languages', () => {
    const tuSkip = firstOf('the-underrot', 'tuSkip')
    const en = renderEn(<PoiLayer pois={[tuSkip]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(en.container)).toEqual({ glyph: '»', name: 'Shortcut' })
    cleanup()
    const fr = renderFr(<PoiLayer pois={[tuSkip]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(fr.container)).toEqual({ glyph: '»', name: 'Raccourci' })
  })

  it('draws an Iron Star with the icon and name of the spell it launches', () => {
    const star = firstOf('iron-docks', 'ironDocksIronStar')
    const spell = getSpell(star.info!.spellId!, 'en')!
    const { container } = renderEn(<PoiLayer pois={[star]} onHover={() => {}} />, { wrapper: svg })
    expect(container.querySelector('image')!.getAttribute('href')).toBe(iconUrl(spell.icon))
    expect(container.querySelector('title')!.textContent).toBe(spell.name)
  })

  it('leaves out the door to another floor, and keeps every other marker at its own index', () => {
    const pois = poisOf('magisters-terrace')
    const door = pois.findIndex((p) => p.type === 'mapLink')
    expect(door).toBeGreaterThanOrEqual(0) // otherwise this proves nothing
    renderEn(<PoiLayer pois={pois} onHover={() => {}} />, { wrapper: svg })
    expect(screen.getAllByTestId(/^poi-/)).toHaveLength(pois.length - 1)
    expect(screen.queryByTestId(`poi-${door}`)).toBeNull()
    pois.forEach((_, i) => {
      if (i !== door) expect(screen.getByTestId(`poi-${i}`)).toBeDefined()
    })
  })

  it('still draws a type it does not know as a question mark', () => {
    // Every type the seasons hold is known, so this point is ours: an unknown one has no real sample.
    const unknown: Poi = { type: 'riftPortal', x: 0, y: -1, sublevel: 1 }
    const { container } = renderEn(<PoiLayer pois={[unknown]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '?', name: 'usable item' })
  })
})

/** The real point of a dungeon whose own name in MDT's English is `name`, numbered `index` if given. */
const named = (slug: string, name: string, index?: number) =>
  poisOf(slug).find((p) => p.info?.name === name && (index === undefined || p.index === index))!

describe('PoiLayer, on the points that name themselves', () => {
  it('puts a snitch’s number where its name leaves room for it, in English', () => {
    const { container } = renderEn(<PoiLayer pois={[named('murder-row', 'Snitch %d Interrogated', 3)]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '◆', name: 'Snitch 3 Interrogated' })
  })

  it('names a snitch in MDT’s French for a French reader', () => {
    const { container } = renderFr(<PoiLayer pois={[named('murder-row', 'Snitch %d Interrogated', 3)]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '◆', name: 'Mouchard 3 interrogé' })
  })

  it('puts a prisoner’s number after a name that leaves no room for it', () => {
    const prisoner = named('maisara-caverns', 'Witherbark Prisoner', 7)
    const en = renderEn(<PoiLayer pois={[prisoner]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(en.container)).toEqual({ glyph: '◆', name: 'Witherbark Prisoner 7' })
    cleanup()
    const fr = renderFr(<PoiLayer pois={[prisoner]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(fr.container)).toEqual({ glyph: '◆', name: 'Prisonnier Fânécorce 7' })
  })

  it('names an offering, which carries no number', () => {
    const { container } = renderFr(<PoiLayer pois={[named('den-of-nalorakk', 'Berry Bush')]} onHover={() => {}} />, { wrapper: svg })
    expect(drawn(container)).toEqual({ glyph: '◆', name: 'Buisson à baies' })
  })

  it('numbers a spell’s name too, and keeps its icon', () => {
    const incense = poisOf('den-of-nalorakk').find((p) => p.info?.spellId && p.index === 2)!
    const spell = getSpell(incense.info!.spellId!, 'fr')!
    const { container } = renderFr(<PoiLayer pois={[incense]} onHover={() => {}} />, { wrapper: svg })
    expect(container.querySelector('image')!.getAttribute('href')).toBe(iconUrl(spell.icon))
    expect(container.querySelector('title')!.textContent).toBe(`${spell.name} 2`)
  })
})

describe('PoiTooltip, on the points that name themselves', () => {
  it('names an offering and gives MDT’s description of it, with no item line', () => {
    renderEn(<PoiTooltip poi={named('den-of-nalorakk', 'Barrel of Apples')} />)
    expect(screen.getByText('Barrel of Apples')).toBeTruthy()
    expect(screen.getByText('Acquire 6 Offerings')).toBeTruthy()
    expect(screen.queryByText('usable item')).toBeNull()
  })

  it('gives them in French for a French reader', () => {
    renderFr(<PoiTooltip poi={named('den-of-nalorakk', 'Barrel of Apples')} />)
    expect(screen.getByText('Tonneau de pommes')).toBeTruthy()
    expect(screen.getByText('Obtenez 6 offrandes')).toBeTruthy()
    expect(screen.queryByText('objet utilisable')).toBeNull()
  })

  it('names a numbered snitch with its number', () => {
    renderEn(<PoiTooltip poi={named('murder-row', 'Snitch %d Interrogated', 4)} />)
    expect(screen.getByText('Snitch 4 Interrogated')).toBeTruthy()
  })
})

describe('PoiTooltip, on the points Season 3 brings', () => {
  it('names a graveyard, with no item line', () => {
    renderEn(<PoiTooltip poi={firstOf('iron-docks', 'graveyard')} />)
    expect(screen.getByText('Graveyard')).toBeTruthy()
    expect(screen.queryByText('usable item')).toBeNull()
  })

  it('names a shortcut in French for a French reader, with no item line', () => {
    renderFr(<PoiTooltip poi={firstOf('the-underrot', 'tuSkip')} />)
    expect(screen.getByText('Raccourci')).toBeTruthy()
    expect(screen.queryByText('objet utilisable')).toBeNull()
  })

  it('says what unlocks a graveyard, under its name', () => {
    renderEn(<PoiTooltip poi={firstOf('iron-docks', 'graveyard')} />)
    expect(screen.getByText('Graveyard')).toBeTruthy()
    expect(screen.getByText('Unlocks after defeating Grimrail Enforcers')).toBeTruthy()
  })

  it('says it in MDT’s French for a French reader', () => {
    renderFr(<PoiTooltip poi={firstOf('iron-docks', 'graveyard')} />)
    expect(screen.getByText('Cimetière')).toBeTruthy()
    expect(screen.getByText('Se déverrouille après avoir vaincu les Massacreurs du Tristerail')).toBeTruthy()
  })

  it('says what unlocks a shortcut, naming it once', () => {
    // MDT's note opens on "Shortcut" too, which the title already says.
    const { container } = renderEn(<PoiTooltip poi={firstOf('the-underrot', 'tuSkip')} />)
    expect(screen.getByText('Shortcut')).toBeTruthy()
    expect(screen.getByText('Unlocks after killing Sporecaller Zancha')).toBeTruthy()
    expect(container.textContent!.match(/Shortcut/g)).toHaveLength(1)
  })

  it('says what unlocks a shortcut in French, naming it once', () => {
    const { container } = renderFr(<PoiTooltip poi={firstOf('the-underrot', 'tuSkip')} />)
    expect(screen.getByText('Raccourci')).toBeTruthy()
    expect(screen.getByText('Se déverrouille après avoir tué Zancha le Mande-spores')).toBeTruthy()
    expect(container.textContent!.match(/Raccourci/g)).toHaveLength(1)
  })

  it('names a graveyard MDT says nothing more of alone', () => {
    const { container } = renderEn(<PoiTooltip poi={firstOf('uldaman-legacy-of-tyr', 'graveyard')} />)
    expect(container.textContent).toBe('Graveyard')
  })

  it('gives an Iron Star its spell’s name and description, as an item', () => {
    const star = firstOf('iron-docks', 'ironDocksIronStar')
    const spell = getSpell(star.info!.spellId!, 'en')!
    renderEn(<PoiTooltip poi={star} />)
    expect(screen.getByText(spell.name)).toBeTruthy()
    expect(screen.getByText(spell.description!)).toBeTruthy()
    expect(screen.getByText('usable item')).toBeTruthy()
  })
})
