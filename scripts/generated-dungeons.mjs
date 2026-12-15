// ABOUTME: Reads the extracted dungeon files back out of src/data/generated/.
// ABOUTME: An archived season, or a preview with no checkout to read, is rebuilt from these instead of MDT.

import fs from 'node:fs'
import path from 'node:path'
import { GENERATED_DIR } from './config.mjs'

/**
 * Every `<slug>.json` in the directory, sorted by slug.
 *
 * A dungeon file is recognised the way `src/lib/data.ts` recognises one — by its `enemies`
 * list — so `dungeons.json`, `seasons.json`, `spells.json`, `npcs.json`, `text-icons.json` and
 * `mdt.json` are left out without being named.
 */
export function readGeneratedDungeons(dir = GENERATED_DIR) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')))
    .filter((data) => Array.isArray(data?.enemies))
    .sort((a, b) => a.slug.localeCompare(b.slug))
}
