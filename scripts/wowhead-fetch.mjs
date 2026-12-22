// ABOUTME: Fetching from Wowhead: retries, a pool of workers, one tooltip per language, an image to disk.
// ABOUTME: Shared by fetch-assets.mjs and fetch-text-icons.mjs, which run their jobs at import.

import fs from 'node:fs'
import { WOWHEAD_LOCALES } from './config.mjs'

/** Runs `worker` over every item with a fixed-size pool. */
export async function pool(items, size, worker) {
  const queue = [...items]
  const results = []
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) {
        const item = queue.shift()
        try {
          results.push(await worker(item))
        } catch (err) {
          results.push({ item, error: err.message })
        }
      }
    }),
  )
  return results
}

export async function fetchRetry(url, init, attempts = 3) {
  let lastErr
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init)
      if (res.ok) return res
      // 404 = the resource is gone for good, no point insisting.
      if (res.status === 404) return null
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, 300 * 2 ** i))
  }
  throw lastErr
}

/** The live game's tooltip of an id. */
const liveTooltip = (kind, id, wowheadLocale) =>
  `https://nether.wowhead.com/tooltip/${kind}/${id}?dataEnv=1&locale=${wowheadLocale}`

/** The test realm's. Established by probing: it answers in English whatever the `locale`. */
const ptrTooltip = (kind, id, wowheadLocale) =>
  `https://nether.wowhead.com/ptr-2/tooltip/${kind}/${id}?locale=${wowheadLocale}`

/** One tooltip, parsed. `parse` is the whole difference between a spell and a creature. */
async function fetchTooltip(url, parse, get) {
  const res = await get(url)
  return res ? parse(await res.json()) : null
}

/**
 * One id in every configured language, base language first.
 *
 * The base is fetched on its own and before the rest: without it there is nothing to build,
 * so there is no point spending a request per remaining locale. Returns null in that case.
 * The merging itself lives in wowhead-tooltip.mjs, where it is tested against captured
 * responses.
 */
export async function fetchLocales(kind, id, parse, get = fetchRetry) {
  const [baseLocale, ...others] = WOWHEAD_LOCALES

  const base = await fetchTooltip(liveTooltip(kind, id, baseLocale.wowhead), parse, get)
  if (!base) return null

  const entries = [{ lang: baseLocale.lang, tooltip: base }]
  for (const { lang, wowhead } of others) {
    entries.push({ lang, tooltip: await fetchTooltip(liveTooltip(kind, id, wowhead), parse, get) })
  }
  return entries
}

/**
 * An id's label, as `build` makes it from the tooltips, or `missing` when Wowhead has none.
 *
 * A preview season lists spells and creatures the live game does not have yet. Those are read from
 * the test realm and marked `ptr`, in the base language alone: storing its English as a
 * translation would pass for one. The mark is what `idsToFetch` asks again for, and what the app
 * links to the test realm's page by.
 */
export async function fetchLabel(kind, id, parse, build, get = fetchRetry) {
  const entries = await fetchLocales(kind, id, parse, get)
  if (entries) return { id, ...build(entries) }

  const [{ lang, wowhead }] = WOWHEAD_LOCALES
  const tooltip = await fetchTooltip(ptrTooltip(kind, id, wowhead), parse, get)
  return tooltip ? { id, ptr: true, ...build([{ lang, tooltip }]) } : { id, missing: true }
}

/** Saves an image to `dest`, unless it is already there and `force` is not set. */
export async function downloadTo(url, dest, { force }) {
  if (!force && fs.existsSync(dest)) return 'cached'
  const res = await fetchRetry(url)
  if (!res) return 'missing'
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()))
  return 'downloaded'
}

/** A spell's icon at 56 px, the size every icon of the codex is kept at. */
export const iconImage = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`
