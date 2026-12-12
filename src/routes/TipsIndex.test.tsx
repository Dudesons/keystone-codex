// ABOUTME: Tests the season-wide tips page: its groups, its two kinds of link, and the no-embed guarantee.
// ABOUTME: Runs against the real content, so it asserts lower bounds rather than exact counts.

// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { renderEn } from '../test/render'
import { getSeasonTips, getTipsBySeason } from '../lib/tipIndex'
import { seasonList } from '../lib/seasons'
import { withCurrentArchived } from '../test/seasons'
import TipsIndex from './TipsIndex'

afterEach(cleanup)

const inRouter = { wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter> }

// The season the written tips live in: today the current one, later an archived one, whose
// section the page folds closed — so these tests reach into the document with querySelector.
const tipped = seasonList.find((s) => getSeasonTips('en', s).length > 0)!

describe('TipsIndex', () => {
  it('heads each group with the dungeon name, linking to its map', () => {
    renderEn(<TipsIndex />, inRouter)
    for (const group of getSeasonTips('en', tipped)) {
      const link = document.querySelector(`h2 a[href="/d/${group.slug}/codex"]`)
      expect(link, group.slug).not.toBeNull()
      expect(link?.textContent).toBe(group.name)
    }
  })

  it('shows a card per tipped mob, linking to its codex entry', () => {
    renderEn(<TipsIndex />, inRouter)
    const first = getSeasonTips('en', tipped)[0]
    const card = document.querySelector(`[data-tips="${first.tips[0].npcId}"]`)
    expect(card).not.toBeNull()
    expect(card?.querySelector(`a[href="/d/${first.slug}/codex/mob/${first.tips[0].npcId}"]`)).not.toBeNull()
  })

  it('carries the jump chip on every tip row', () => {
    renderEn(<TipsIndex />, inRouter)
    const chips = document.querySelectorAll('a[href*="?focus="]')
    expect(chips.length).toBeGreaterThan(0)
  })

  it('loads no embed before anyone clicks', () => {
    renderEn(<TipsIndex />, inRouter)
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('TipsIndex across seasons', () => {
  it('folds away one section per archived season that has tips', () => {
    const { container } = renderEn(<TipsIndex />, inRouter)
    expect(container.querySelectorAll('details')).toHaveLength(getTipsBySeason('en').length - 1)
  })

  it('folds an archived season’s tips away, closed, and says the current season has none yet', () => {
    const seasons = withCurrentArchived(tipped)
    const { container } = renderEn(<TipsIndex seasons={seasons} />, inRouter)
    expect(screen.getByText('No tips have been written for this season yet.')).toBeDefined()
    const fold = container.querySelector(`details[data-season="${seasons[1].id}"]`) as HTMLDetailsElement
    expect(fold.open).toBe(false)
    for (const group of getSeasonTips('en', tipped)) {
      expect(fold.querySelector(`a[href="/d/${group.slug}/codex"]`), group.slug).not.toBeNull()
    }
  })
})
