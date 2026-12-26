// ABOUTME: Checks a row is a mob, carries its spell chips, and links into the codex.
// ABOUTME: Runs against the real Altar of Fangs derivation, not a hand-built list.

// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MobTable from './MobTable'
import { loadDungeon } from '../../lib/codex'
import { getLookup, registerDungeon } from '../../lib/data'
import { getHighlights } from '../../lib/highlights'
import { KeyLevelProvider } from '../../lib/keyLevel'
import { luaToRoute, nextColor } from '../../lib/mdt/route'
import { decodeMdtString } from '../../lib/mdt/string'
import { routeBriefing } from '../../lib/routeBriefing'
import { listedTwice } from '../../test/listedTwice'
import { renderEn, renderFr } from '../../test/render'

afterEach(cleanup)

const SLUG = 'altar-of-fangs'
// Awaited here rather than in a beforeAll: the rows below are read while the file is collected.
await Promise.all([loadDungeon(SLUG, 'en'), loadDungeon(SLUG, 'fr')])
const mobs = getHighlights(SLUG).mobs

const mount = () =>
  renderEn(<MobTable slug={SLUG} mobs={mobs} />, { wrapper: MemoryRouter })

describe('MobTable', () => {
  it('shows one row per mob', () => {
    const { container } = mount()
    expect(container.querySelectorAll('[data-mob]')).toHaveLength(mobs.length)
  })

  it('renders the rows in the order the derivation gives', () => {
    const { container } = mount()
    const ids = [...container.querySelectorAll('[data-mob]')].map((el) => el.getAttribute('data-mob'))
    expect(ids).toEqual(mobs.map((m) => String(m.npcId)))
  })

  it('names the mob and links it into the codex', () => {
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(twinfang.textContent).toContain('Twinfang Harrower')
    expect(twinfang.querySelector(`a[href="/d/${SLUG}/codex/mob/261554"]`)).not.toBeNull()
  })

  it("shows the mob's portrait, from its displayId", () => {
    const { container } = mount()
    // Twinfang Harrower carries displayId 147569 (src/data/generated/altar-of-fangs.json), raised from 142386 by MDT 6.2.8,
    // and public/portraits/147569.webp exists among the portraits fetched.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    const img = twinfang.querySelector('img')
    expect(img?.getAttribute('src')).toContain('portraits/147569.webp')
  })

  it("puts every prio-1 spell of the mob on its row, linked into the mob's codex entry", () => {
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(twinfang.textContent).toContain('Duostrike')
    expect(twinfang.textContent).toContain('Paralyzing Shots')
    // The briefing keeps you here: a chip opens the codex card, which carries the cast time
    // and the description the chip has no room for, and links out to Wowhead from there. The
    // hash names the spell so the card lands on it rather than at the top.
    expect(
      twinfang.querySelector(`a[href="/d/${SLUG}/codex/mob/261554#spell-1294572"]`),
    ).not.toBeNull()
  })

  it('leaves nothing on the page that navigates away from the app', () => {
    const { container } = mount()
    expect(container.querySelector('a[href*="wowhead.com"]')).toBeNull()
  })

  it('shows the threat as a badge', () => {
    mount()
    expect(screen.getAllByText('Watch out').length).toBeGreaterThan(0)
  })

  it('names the dispel type MDT declares for a dispellable spell', () => {
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    // Twinfang's Paralyzing Shots (1294567) carries tag: dispel and MDT's own
    // dispel: ['magic'] — the DISPEL tag alone would not say which school clears it.
    expect(twinfang.textContent).toContain('magic')
  })

  it('renders nothing at all when there is nothing to show', () => {
    const { container } = renderEn(<MobTable slug={SLUG} mobs={[]} />, { wrapper: MemoryRouter })
    expect(container.querySelector('[data-mob]')).toBeNull()
  })

  it("folds a mob's trap under a disclosure on its own row, collapsed by default", () => {
    const { container } = mount()
    // Twinfang Harrower is `threat: medium` / `role: miniboss`, so it earns a row, and it
    // carries a written trap — the row's disclosure is what shows it.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    const disclosure = twinfang.querySelector('details[data-trap]') as HTMLDetailsElement | null
    expect(disclosure).not.toBeNull()
    expect(disclosure!.open).toBe(false)
  })

  it("reveals the row's trap sentence once its disclosure is opened", () => {
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    const disclosure = twinfang.querySelector('details[data-trap]') as HTMLDetailsElement
    fireEvent.click(disclosure.querySelector('summary')!)
    expect(disclosure.open).toBe(true)
    expect(disclosure.querySelector('p')?.textContent).toContain(
      'Duostrike is a genuine tank buster',
    )
  })

  it('renders the trap sentence as markdown', () => {
    const { container } = mount()
    // Ritual Chieftain (270306) is `threat: high`, so it earns a row too, and its trap is the
    // only one in the codex written with bold markdown — around the two spells that chain
    // into a kill (content/altar-of-fangs/270306-ritual-chieftain.md).
    const chieftain = container.querySelector('[data-mob="270306"]')!
    const disclosure = chieftain.querySelector('details[data-trap]')!
    expect(disclosure.querySelector('strong')).not.toBeNull()
  })

  it('gives a trap’s damage at the level of the page', () => {
    const { container } = renderEn(
      <KeyLevelProvider level={12}>
        <MobTable slug={SLUG} mobs={mobs} />
      </KeyLevelProvider>,
      { wrapper: MemoryRouter },
    )
    // Ritual Chieftain's trap quotes 581k: 581,000 × 1.2 × 1.07^9 × 1.1^2 = 1,550,946
    expect(container.querySelector('[data-trap="270306"] p')!.textContent).toContain('1.55M')
  })

  it('shows no trap disclosure for a row whose mob has none written', () => {
    // Ascendant Serpent (261573) is `threat: high` / `role: miniboss` with one prio-1 spell —
    // it earns a row — but its `trap:` is left empty in
    // content/altar-of-fangs/261573-ascendant-serpent.md, so its row shows no disclosure.
    const { container } = mount()
    const serpent = container.querySelector('[data-mob="261573"]')!
    expect(serpent.querySelector('details[data-trap]')).toBeNull()
  })

  it('speaks French when the reader does, spell names and tags alike', () => {
    // The derivation is keyed by locale, so the French rows are a different object graph.
    const fr = getHighlights(SLUG, 'fr').mobs
    const { container } = renderFr(<MobTable slug={SLUG} mobs={fr} />, { wrapper: MemoryRouter })
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(twinfang.textContent).toContain('À surveiller')
    // tag.dodge is DODGE in English and ESQUIVE in French — the chips go through i18n too.
    expect(container.textContent).toContain('ESQUIVE')
  })
})

/**
 * The rows a route's briefing gives the table: the pulls of the route MDT exported in
 * `real-export.txt`. Pull 1 holds five mobs, pull 6 Bloodletters with no `prio: 1` spell, pull 9 a boss.
 */
describe('MobTable, given the mobs of a pull', () => {
  const exported = fs
    .readFileSync(path.join(__dirname, '..', '..', 'lib', 'mdt', '__fixtures__', 'real-export.txt'), 'utf8')
    .trim()
  const route = luaToRoute(decodeMdtString(exported).table)
  const pulls = routeBriefing(route, SLUG, getLookup(SLUG)!, 'en')

  const mountPull = (index: number, trapsOpen?: boolean) =>
    renderEn(<MobTable slug={SLUG} mobs={pulls[index].mobs} trapsOpen={trapsOpen} />, { wrapper: MemoryRouter })

  it('shows how many units the pull holds, before the mob’s name', () => {
    const { container } = mountPull(0)
    const descendant = container.querySelector('[data-mob="261553"]')!
    expect(descendant.querySelector('[data-count]')!.textContent).toBe('9×')
    expect(descendant.textContent).toMatch(/^9×Ravenous Descendant/)
  })

  it('shows no count on the Overview, whose rows carry none', () => {
    const { container } = mount()
    expect(container.querySelector('[data-count]')).toBeNull()
  })

  it('marks a boss, on its own row alone', () => {
    const { container } = mountPull(8)
    const coil = container.querySelector<HTMLElement>('[data-mob="259446"]')!
    expect(within(coil).getByText('BOSS')).toBeDefined()
    expect(screen.getAllByText('BOSS')).toHaveLength(1)
  })

  it('marks no boss on the Overview, whose table holds none', () => {
    mount()
    expect(screen.queryByText('BOSS')).toBeNull()
  })

  it('gives a mob with no prio-1 spell a row with no chip', () => {
    const { container } = mountPull(5)
    const bloodletter = container.querySelector('[data-mob="261552"]')!
    expect(bloodletter.textContent).toContain('Bloodletter')
    expect(bloodletter.querySelector('a[href*="#spell-"]')).toBeNull()
  })

  it('opens every trap sentence when asked to', () => {
    const { container } = mountPull(0, true)
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.length).toBeGreaterThan(0)
    expect(traps.every((trap) => trap.open)).toBe(true)
  })

  it('still folds the trap sentences of a pull when not asked to open them', () => {
    const { container } = mountPull(0)
    const traps = [...container.querySelectorAll<HTMLDetailsElement>('details[data-trap]')]
    expect(traps.some((trap) => trap.open)).toBe(false)
  })

  it('gives each entry of an npc id MDT lists twice a row of its own', () => {
    const { dungeon, first, second } = listedTwice(getLookup(SLUG)!.dungeon)
    registerDungeon({ ...dungeon, slug: 'listed-twice' })
    const clones = [first, second].map((e) => ({ enemyIdx: e.mdtIdx, cloneIdx: e.clones[0].mdtIdx }))
    const [pull] = routeBriefing(
      { ...route, pulls: [{ color: nextColor(0), clones }] },
      SLUG,
      getLookup('listed-twice')!,
      'en',
    )
    // React reports two rows under one key on the console.
    const complaints = vi.spyOn(console, 'error')
    const { container } = renderEn(<MobTable slug={SLUG} mobs={pull.mobs} />, { wrapper: MemoryRouter })
    expect(container.querySelectorAll(`[data-mob="${first.id}"]`)).toHaveLength(2)
    expect(complaints).not.toHaveBeenCalled()
    complaints.mockRestore()
  })
})

describe('A reader’s pick of tags', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  /** The chip that holds a spell's name, in a mob's row. */
  const chipOf = (row: Element, name: string) =>
    within(row as HTMLElement).getByRole('link', { name }).closest('[data-chip]')!

  it('dims no chip while nothing is picked', () => {
    const { container } = mount()
    expect(container.querySelectorAll('[data-chip]').length).toBeGreaterThan(0)
    expect(container.querySelector('[data-dimmed]')).toBeNull()
  })

  it('leaves the chips of a picked tag lit, and dims the others in place', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = mount()
    // Twinfang Harrower: Duostrike is `tag: tank`, Paralyzing Shots `tag: dispel`.
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(false)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(true)
    // Dimmed, not removed: the table keeps every row and every chip.
    expect(container.querySelectorAll('[data-mob]')).toHaveLength(mobs.length)
  })

  it('follows the pick to another tag', () => {
    localStorage.setItem('keystone-tags', 'dispel')
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    expect(chipOf(twinfang, 'Duostrike').hasAttribute('data-dimmed')).toBe(true)
    expect(chipOf(twinfang, 'Paralyzing Shots').hasAttribute('data-dimmed')).toBe(false)
  })

  it('keeps a dimmed chip a link into the codex', () => {
    localStorage.setItem('keystone-tags', 'tank')
    const { container } = mount()
    const twinfang = container.querySelector('[data-mob="261554"]')!
    const shots = chipOf(twinfang, 'Paralyzing Shots')
    expect(shots.hasAttribute('data-dimmed')).toBe(true)
    expect(shots.querySelector(`a[href="/d/${SLUG}/codex/mob/261554#spell-1294567"]`)).not.toBeNull()
  })
})
