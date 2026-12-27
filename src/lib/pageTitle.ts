// ABOUTME: The title of a page, for the browser's tab and history: what it is focused on, its own words, the site's name.
// ABOUTME: Pure and free of React; usePageTitle writes the result to the document.

/** The site's name. A name, not a string to translate. */
export const SITE_NAME = 'Keystone Codex'

export interface PageName {
  /** The page's own words, widest first: a dungeon's name and its tab, or a page's title. */
  page?: string[]
  /** What the page is focused on — a mob. Shown first, so a tab cut short still names it. */
  focus?: string
}

/** `focus — page · words — site`, each part left out when it is empty. */
export function pageTitle({ focus, page = [] }: PageName = {}): string {
  return [focus, page.filter(Boolean).join(' · '), SITE_NAME].filter(Boolean).join(' — ')
}
