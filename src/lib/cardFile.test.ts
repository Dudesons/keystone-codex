// ABOUTME: Tests reading one card file: its dungeon folder, its language suffix and its frontmatter.
// ABOUTME: Runs on the reference pair under content/altar-of-fangs/, read off disk.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardFile } from './cardFile'

const read = (path: string) => parseCardFile(path, readFileSync(path, 'utf8'))

describe('parseCardFile', () => {
  it('reads a base card: its dungeon, the default language and its frontmatter', () => {
    const parsed = read('content/altar-of-fangs/270306-ritual-chieftain.md')!
    expect(parsed.slug).toBe('altar-of-fangs')
    expect(parsed.locale).toBe('en')
    expect(parsed.card.name).toBe('270306-ritual-chieftain')
    expect(parsed.card.path).toBe('content/altar-of-fangs/270306-ritual-chieftain.md')
    expect(parsed.card.data.npcId).toBe(270306)
  })

  it('reads the language off a translation, and leaves it out of the name', () => {
    const parsed = read('content/altar-of-fangs/270306-ritual-chieftain.fr.md')!
    expect(parsed.locale).toBe('fr')
    expect(parsed.card.name).toBe('270306-ritual-chieftain')
  })

  it('accepts a glob’s relative path and Windows separators', () => {
    expect(parseCardFile('../../content/kings-rest/_dungeon.md', '')?.slug).toBe('kings-rest')
    expect(parseCardFile('C:\\repo\\content\\kings-rest\\_dungeon.fr.md', '')?.locale).toBe('fr')
  })

  it('refuses a path outside content/<slug>/', () => {
    expect(parseCardFile('README.md', '')).toBeUndefined()
  })
})
