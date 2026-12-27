// ABOUTME: The repository's addresses, checked against the files they name: the tip form, its field ids, and each language's contributor guide.
// ABOUTME: A renamed form, field or guide fails here instead of leaving a card's link that fills nothing.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { LOCALES } from './i18n/locales'
import { guideFile, guideUrl, REPO, TIP_FORM, tipFormUrl } from './repository'

const root = fileURLToPath(new URL('../../', import.meta.url))
const forms = join(root, '.github', 'ISSUE_TEMPLATE')

const subject = { dungeon: 'Altar of Fangs (altar-of-fangs)', mob: "Rav'i (259445)" }

interface FormField {
  type: string
  id?: string
  validations?: { required?: boolean }
}

/** The real form, as GitHub reads it. */
const form = () => parseYaml(readFileSync(join(forms, TIP_FORM), 'utf8')) as { labels: string[]; body: FormField[] }

describe('the tip form’s address', () => {
  it('opens a new issue of the repository, on the tip form', () => {
    const url = new URL(tipFormUrl(subject))
    expect(`${url.origin}${url.pathname}`).toBe(`${REPO}/issues/new`)
    expect(url.searchParams.get('template')).toBe(TIP_FORM)
  })

  it('carries the dungeon and the mob', () => {
    const { searchParams } = new URL(tipFormUrl(subject))
    expect(searchParams.get('dungeon')).toBe(subject.dungeon)
    expect(searchParams.get('mob')).toBe(subject.mob)
  })

  it('keeps an accent, an apostrophe and an ampersand through the encoding', () => {
    // An ampersand left as it is would cut the value short and start a parameter of its own.
    const awkward = { dungeon: 'Donjon d’été (some-slug)', mob: 'Écailles & crocs (1)' }
    const { searchParams } = new URL(tipFormUrl(awkward))
    expect(searchParams.get('dungeon')).toBe(awkward.dungeon)
    expect(searchParams.get('mob')).toBe(awkward.mob)
    expect([...searchParams.keys()]).toEqual(['template', 'dungeon', 'mob'])
  })
})

describe('the form the address names', () => {
  it('exists where GitHub looks for it', () => {
    expect(existsSync(join(forms, TIP_FORM))).toBe(true)
  })

  it('has, as text inputs, every field the address fills', () => {
    // GitHub fills text fields only, by their id: a field renamed in the form, or turned into
    // another kind, would leave the reader an empty form with no error anywhere.
    const inputs = form()
      .body.filter((field) => field.type === 'input')
      .map((field) => field.id)
    const filled = [...new URL(tipFormUrl(subject)).searchParams.keys()].filter((key) => key !== 'template')
    expect(filled).toEqual(['dungeon', 'mob'])
    for (const key of filled) expect(inputs).toContain(key)
  })

  it('asks for the dungeon, the mob and the tip, and leaves the pull and the media optional', () => {
    const fields = form().body.filter((field) => field.id)
    expect(fields.map((field) => field.id)).toEqual(['dungeon', 'mob', 'pull', 'tip', 'media'])
    expect(fields.filter((field) => field.validations?.required).map((field) => field.id)).toEqual([
      'dungeon',
      'mob',
      'tip',
    ])
  })

  it('takes a file in the fields a screenshot can be dropped into', () => {
    // GitHub accepts an attachment in a textarea, not in an input.
    const kind = (id: string) => form().body.find((field) => field.id === id)?.type
    expect(kind('tip')).toBe('textarea')
    expect(kind('media')).toBe('textarea')
  })

  it('is labelled as a tip', () => {
    expect(form().labels).toEqual(['tip'])
  })
})

describe('the contributor guide', () => {
  it('is the English file for an English reader, and its sibling for a French one', () => {
    expect(guideFile('en')).toBe('CONTRIBUTING.md')
    expect(guideFile('fr')).toBe('CONTRIBUTING.fr.md')
  })

  it.each(LOCALES)('exists at the root of the repository in %s', (locale) => {
    expect(existsSync(join(root, guideFile(locale)))).toBe(true)
  })

  it.each(LOCALES)('is linked on the main branch in %s', (locale) => {
    expect(guideUrl(locale)).toBe(`${REPO}/blob/main/${guideFile(locale)}`)
  })
})
