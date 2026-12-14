// ABOUTME: Rewrites only the identifying bytes inside an MDT export fixture: the route name
// ABOUTME: and its author's name/realm. Surgical on purpose: re-encoding the whole fixture
// ABOUTME: would make the codec test circular.

/**
 * Replaces the identifying strings inside an MDT export fixture — the route's `text` and its
 * `createdBy` author's `name` and `realm`. Every occurrence is patched: a batch's routes are named
 * `<name> 1`, `<name> 2`, … in the string's order, while a single route keeps `<name>`.
 *
 * Deliberately surgical: it touches ONLY the bytes of those three string values. Decoding
 * and re-encoding the whole fixture with our own encoder would make the compatibility test
 * circular — it would compare our code to itself. By patching in place, the other bytes stay
 * the ones the game produced, and the test keeps proving that our encoder reproduces MDT's
 * byte layout.
 *
 *   node scripts/patch-fixture-name.mjs "weekly route" [fixture path]
 *
 * The fixture path defaults to `src/lib/mdt/__fixtures__/real-export.txt`. `createdBy.name`
 * and `createdBy.realm` — when the fixture has a `createdBy` table at all — are always
 * replaced with `Anon`, since nothing downstream reads them for anything but display.
 */

import fs from 'node:fs'
import path from 'node:path'
import pako from 'pako'
import { patchStrings } from './fixture-patch.mjs'

const NEW_NAME = process.argv[2] ?? 'weekly route'
const FIXTURE = path.resolve(process.argv[3] ?? 'src/lib/mdt/__fixtures__/real-export.txt')
const ANON = 'Anon'
const PREFIX = '!~MDT2~'

const raw = fs.readFileSync(FIXTURE, 'utf8').trim()
const original = Buffer.from(pako.inflateRaw(Buffer.from(raw.slice(PREFIX.length), 'base64')))

/** One route keeps the name given; a batch's routes are numbered in the string's order. */
const routeName = (n, count) => (count === 1 ? NEW_NAME : `${NEW_NAME} ${n}`)

let patched = original
for (const [key, replacement, required] of [
  ['text', routeName, true],
  ['name', () => ANON, false],
  ['realm', () => ANON, false],
]) {
  const { buffer, replaced } = patchStrings(patched, key, replacement)
  if (replaced.length === 0) {
    if (required) throw new Error(`no '${key}' field found in the fixture`)
    console.log(`no '${key}' field in this fixture, left untouched`)
  }
  replaced.forEach((old, i) => console.log(`'${key}' ${i + 1}/${replaced.length}: "${old}" -> "${replacement(i + 1, replaced.length)}"`))
  patched = buffer
}

fs.writeFileSync(FIXTURE, `${PREFIX}${Buffer.from(pako.deflateRaw(patched)).toString('base64')}\n`, 'utf8')

console.log(`${original.length} bytes originally, ${patched.length} after the patch`)
