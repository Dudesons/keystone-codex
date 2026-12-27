// ABOUTME: Writes a page's title to the browser's tab and history, and again whenever it changes.
// ABOUTME: Called by each page with its own name, so a change of language or of mob retitles it.

import { useEffect } from 'react'
import { pageTitle, type PageName } from './pageTitle'

/**
 * Nothing is restored when the page leaves: the next page writes its own title. While a page
 * loads, or while a failure's screen stands in for it, the tab keeps the title of the page before.
 */
export function usePageTitle(name?: PageName): void {
  const title = pageTitle(name)
  useEffect(() => {
    document.title = title
  }, [title])
}
