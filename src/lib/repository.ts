// ABOUTME: The repository's addresses: its source, the contributor guide in a reader's language, and the tip form filled for a mob.
// ABOUTME: The only place the app names the repository; a fork that deploys changes it here.

import type { Locale } from './i18n/locales'

export const REPO = 'https://github.com/Dudesons/keystone-codex'

/** The contributor guide's file: `CONTRIBUTING.md`, or its sibling in the reader's language. */
export const guideFile = (locale: Locale): string =>
  locale === 'en' ? 'CONTRIBUTING.md' : `CONTRIBUTING.${locale}.md`

export const guideUrl = (locale: Locale): string => `${REPO}/blob/main/${guideFile(locale)}`

/** The issue form a card's link opens, a file of `.github/ISSUE_TEMPLATE/`. */
export const TIP_FORM = 'tip.yml'

/**
 * What the form is opened about. Each key is the `id` of a text input of the form: GitHub fills a
 * form's text fields from the address, by id, and `repository.test.ts` checks each key against the
 * real form.
 */
export interface TipSubject {
  dungeon: string
  mob: string
}

/** The address that opens the tip form with its dungeon and its mob already written. */
export function tipFormUrl(subject: TipSubject): string {
  const query = new URLSearchParams({ template: TIP_FORM, ...subject })
  return `${REPO}/issues/new?${query.toString()}`
}
