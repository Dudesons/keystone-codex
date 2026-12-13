// ABOUTME: The Vite plugin serving the codex's data as virtual modules, so a page loads only the dungeon it shows.
// ABOUTME: One base module per dungeon, one per translated language, and the table of imports that reaches them.

import { relative } from 'node:path'
import type { Plugin, Rollup } from 'vite'
import { DEFAULT_LOCALE, LOCALES, isLocale } from '../lib/i18n/locales'
import { listSlugs, readBaseBundle, readLocaleBundle } from './bundles'

const VIRTUAL = 'virtual:codex/'
const RESOLVED = `\0${VIRTUAL}`
const TRANSLATED = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE)

const asModule = (value: unknown): string => `export default ${JSON.stringify(value)}\n`
const importOf = (id: string): string => `() => import(${JSON.stringify(VIRTUAL + id)})`

/** `virtual:codex/loaders`: each entry an `import()`, which Rollup turns into a chunk of its own. */
function loadersModule(root: string): string {
  const rows = listSlugs(root).map((slug) => {
    const locales = TRANSLATED.map((locale) => `${JSON.stringify(locale)}: ${importOf(`locale/${locale}/${slug}`)}`)
    return `    ${JSON.stringify(slug)}: { base: ${importOf(`base/${slug}`)}, locales: { ${locales.join(', ')} } },`
  })
  return `export default {\n  dungeons: {\n${rows.join('\n')}\n  },\n}\n`
}

/** A codex chunk is named after what it holds, so the network panel and the end-to-end tests can tell them apart. */
export function chunkFileName(chunk: Rollup.PreRenderedChunk): string {
  const id = chunk.facadeModuleId
  return id?.startsWith(RESOLVED)
    ? `assets/codex-${id.slice(RESOLVED.length).replace(/\//g, '-')}-[hash].js`
    : 'assets/[name]-[hash].js'
}

export function codexData(root: string = process.cwd()): Plugin {
  return {
    name: 'codex-data',
    config: () => ({ build: { rollupOptions: { output: { chunkFileNames: chunkFileName } } } }),
    resolveId: (id) => (id.startsWith(VIRTUAL) ? `\0${id}` : undefined),
    load(id) {
      if (!id.startsWith(RESOLVED)) return undefined
      const [kind, ...rest] = id.slice(RESOLVED.length).split('/')
      if (kind === 'loaders') return loadersModule(root)
      if (kind === 'base' && rest.length === 1) return asModule(readBaseBundle(root, rest[0]))
      if (kind === 'locale' && rest.length === 2 && isLocale(rest[0])) {
        return asModule(readLocaleBundle(root, rest[1], rest[0]))
      }
      this.error(`No codex module is called "${id.slice(1)}".`)
    },
    // A card or a generated file was added, edited or deleted. Any codex module may hold it, so all of
    // them are dropped and the page reloads, rather than tracing which ones read that file.
    hotUpdate({ file }) {
      if (this.environment.name !== 'client') return
      const path = relative(root, file).replace(/\\/g, '/')
      if (!path.startsWith('content/') && !path.startsWith('src/data/generated/')) return
      const { moduleGraph, hot } = this.environment
      for (const [id, module] of moduleGraph.idToModuleMap) {
        if (id.startsWith(RESOLVED)) moduleGraph.invalidateModule(module)
      }
      hot.send({ type: 'full-reload' })
      return []
    },
  }
}
