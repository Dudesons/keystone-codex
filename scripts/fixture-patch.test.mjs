// ABOUTME: Tests the fixture anonymiser's byte surgery: every occurrence of a key rewritten, the rest
// ABOUTME: of MDT's bytes untouched, and the committed fixtures unchanged by a second pass.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pako from 'pako'
import { describe, expect, it } from 'vitest'
import { decodeCbor, encodeCbor } from '../src/lib/mdt/cbor'
import { patchStrings } from './fixture-patch.mjs'

const PREFIX = '!~MDT2~'
const FIXTURES = fileURLToPath(new URL('../src/lib/mdt/__fixtures__/', import.meta.url))

/** A fixture's decompressed CBOR, or null when the file is absent. */
function cborOf(file) {
  const at = path.join(FIXTURES, file)
  if (!fs.existsSync(at)) return null
  const raw = fs.readFileSync(at, 'utf8').trim()
  return Buffer.from(pako.inflateRaw(Buffer.from(raw.slice(PREFIX.length), 'base64')))
}

const lua = (...entries) => new Map(entries)

describe('patchStrings', () => {
  it('rewrites the value after every occurrence of the key, numbering them', () => {
    const route = (text, name) => lua(['text', text], ['createdBy', lua(['name', name], ['realm', 'Somewhere'])])
    const cbor = Buffer.from(encodeCbor(lua(['routeBatch', 1], ['routes', lua([1, route('Mine', 'Me')], [2, route('Yours', 'You')])])))
    const texts = patchStrings(cbor, 'text', (n, count) => `batch route ${n} of ${count}`)
    const names = patchStrings(texts.buffer, 'name', () => 'Anon')
    expect(texts.replaced).toEqual(['Mine', 'Yours'])
    expect(names.replaced).toEqual(['Me', 'You'])
    const routes = decodeCbor(names.buffer).get('routes')
    expect(routes.get(1).get('text')).toBe('batch route 1 of 2')
    expect(routes.get(2).get('text')).toBe('batch route 2 of 2')
    expect(routes.get(2).get('createdBy').get('name')).toBe('Anon')
    expect(routes.get(2).get('createdBy').get('realm')).toBe('Somewhere')
  })

  it('returns the buffer unchanged when the key is absent', () => {
    const cbor = Buffer.from(encodeCbor(lua(['text', 'Mine'])))
    const { buffer, replaced } = patchStrings(cbor, 'realm', () => 'Anon')
    expect(replaced).toEqual([])
    expect(buffer.equals(cbor)).toBe(true)
  })

  // A second pass with the values a fixture already carries must give back the very bytes committed:
  // the rewrite reproduces what the single-occurrence script wrote.
  for (const [file, name] of [
    ['real-export.txt', 'weekly route'],
    ['real-export-strokes.txt', 'weekly route'],
    ['real-export-markers.txt', 'marked route'],
  ]) {
    const cbor = cborOf(file)
    const run = cbor ? it : it.skip
    run(`leaves ${file} as committed when patched with its own values`, () => {
      let out = patchStrings(cbor, 'text', () => name).buffer
      out = patchStrings(out, 'name', () => 'Anon').buffer
      out = patchStrings(out, 'realm', () => 'Anon').buffer
      expect(out.equals(cbor)).toBe(true)
    })
  }

  const batch = cborOf('real-export-batch.txt')
  const runBatch = batch ? it : it.skip
  runBatch('finds the batch anonymised: one numbered name per route, and no author left', () => {
    const texts = patchStrings(batch, 'text', (n) => `batch route ${n}`)
    expect(texts.replaced.length).toBeGreaterThan(1)
    expect(texts.replaced).toEqual(texts.replaced.map((_, i) => `batch route ${i + 1}`))
    expect(texts.buffer.equals(batch)).toBe(true)
    for (const key of ['name', 'realm']) {
      expect(patchStrings(batch, key, () => 'Anon').replaced.every((v) => v === 'Anon')).toBe(true)
    }
  })
})
