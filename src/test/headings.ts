// ABOUTME: Finds the headings a rendered card or plan shows with nothing under them.
// ABOUTME: Reads HTML as text, so a node test, a jsdom test and a browser test all run the same check.

/**
 * The text of every heading in `html` with nothing under it: only whitespace stands between it
 * and the next heading of its own level or above, or the end of the text.
 *
 * A heading whose section holds nothing but deeper empty headings is reported through the last
 * of them, which is followed by the end of that section. Either way the list is not empty.
 */
export function emptyHeadings(html: string): string[] {
  const empty: string[] = []
  for (const [, level, text, next] of html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>\s*(?=<h([1-6])|$)/g)) {
    if (next === undefined || Number(next) <= Number(level)) empty.push(text)
  }
  return empty
}
