// ABOUTME: Tests how a page's title is composed: what the page is focused on, the page's own words, then the site's name.
// ABOUTME: The home page and any page with nothing to say carry the site's name alone.

import { describe, expect, it } from 'vitest'
import { SITE_NAME, pageTitle } from './pageTitle'

describe('pageTitle', () => {
  it('is the site’s name alone for a page with nothing of its own to say', () => {
    expect(SITE_NAME).toBe('Keystone Codex')
    expect(pageTitle()).toBe('Keystone Codex')
    expect(pageTitle({})).toBe('Keystone Codex')
    expect(pageTitle({ page: [] })).toBe('Keystone Codex')
  })

  it('puts a page’s own word before the site’s name', () => {
    expect(pageTitle({ page: ['Tips'] })).toBe('Tips — Keystone Codex')
  })

  it('joins a dungeon and its tab', () => {
    expect(pageTitle({ page: ['Altar of Fangs', 'Codex'] })).toBe('Altar of Fangs · Codex — Keystone Codex')
  })

  it('puts what the page is focused on first, so a tab cut short still names it', () => {
    expect(pageTitle({ focus: "Rav'i", page: ['Altar of Fangs', 'Codex'] })).toBe(
      "Rav'i — Altar of Fangs · Codex — Keystone Codex",
    )
  })

  it('leaves out an empty focus and empty words', () => {
    expect(pageTitle({ focus: '', page: ['Altar of Fangs', ''] })).toBe('Altar of Fangs — Keystone Codex')
  })
})
