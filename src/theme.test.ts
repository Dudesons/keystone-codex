// ABOUTME: Checks that every theme colour the app's source names is defined in src/index.css.
// ABOUTME: Tailwind drops a utility whose colour is undefined, silently, so only this test sees it.

import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../', import.meta.url))
const src = join(root, 'src')

/** `ink-500` for every `--color-ink-500:` the theme declares. */
const defined = new Set(
  [...readFileSync(join(src, 'index.css'), 'utf8').matchAll(/--color-([a-z]+-[a-z0-9]+)\s*:/g)].map((m) => m[1]),
)
const families = [...new Set([...defined].map((name) => name.split('-')[0]))]

/** The utilities that take a colour, as Tailwind spells them before the colour's name. */
const UTILITIES =
  'text|bg|border(?:-[xytrbl])?|ring(?:-offset)?|fill|stroke|outline|divide|decoration|placeholder|caret|accent|shadow|from|via|to'
const utility = new RegExp(`(?<![\\w-])(?:${UTILITIES})-((?:${families.join('|')})-[a-z0-9]+)(?![\\w-])`, 'g')
const variable = /var\(--color-([a-z]+-[a-z0-9]+)\)/g

/** The app's own source: what ships, not the tests that assert on it, nor generated data. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

/** Every theme colour named in the source, as `file: name`. */
const uses = sourceFiles(src).flatMap((path) => {
  const text = readFileSync(path, 'utf8')
  const file = relative(root, path).replaceAll('\\', '/')
  return [...text.matchAll(utility), ...text.matchAll(variable)].map((m) => ({ file, name: m[1] }))
})

describe('Theme colours', () => {
  it('reads the colours a component names, in every form the source writes them', () => {
    const names = (file: string) => uses.filter((u) => u.file === file).map((u) => u.name)
    // A variant prefix and an opacity suffix: `bg-gold-500/15` behind nothing, `text-gold-400`.
    expect(names('src/components/LocaleSwitcher.tsx')).toEqual(expect.arrayContaining(['gold-500', 'gold-400']))
    // A family other than ink and gold, behind `hover:`.
    expect(names('src/components/route/RoutePanel.tsx')).toContain('threat-lethal')
    // A CSS variable in an inline style.
    expect(names('src/components/map/ObjectLayer.tsx')).toContain('gold-400')
  })

  it('defines every one of them in the theme', () => {
    const missing = uses.filter((u) => !defined.has(u.name)).map((u) => `${u.file}: ${u.name}`)
    expect(missing).toEqual([])
  })
})
