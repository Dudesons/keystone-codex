# MDT text objects kept through an edit — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** an MDT text object moved or rewritten here keeps `tx` and its style (`d[6..10]`) in the
exported MDT string, so the game still draws it as the styled label it was.

**Architecture:** `objectsToLua` (`src/lib/mdt/objects.ts`) passes the source entry of an edited
note to `noteToLua`. `noteToLua` writes over a copy of that entry: position, sublevel and text,
and nothing else. A note created here, with no entry of its own, is built from nothing, as today.
Strokes are not changed.

**Tech Stack:** TypeScript, Vitest 4 (node and jsdom), Playwright 1.62 (Chromium), the hand-written
CBOR codec in `src/lib/mdt/cbor.ts`.

**Spec:** [`docs/plans/2026-12-14-text-objects-design.md`](2026-12-14-text-objects-design.md).
Read it first: it carries the decisions and their reasons, and this plan does not repeat them.

## Global Constraints

- Read `.claude/skills/mdt-pipeline/SKILL.md` and `.claude/skills/testing/SKILL.md` before
  touching anything.
- TDD: every test is watched failing before the code that makes it pass.
- Pristine output: run Vitest with `--reporter=verbose`, since its default reporter hides the
  console output of tests that pass.
- Every code file starts with two `ABOUTME: ` lines. Comments describe the code as it is, never its
  history.
- Language: code, comments, commits and docs in English.
- Commit style: imperative subject, no `feat:` prefix, a body saying why. The last line is
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Git:
  - stage files by name, never with `-u` or `-A`;
  - `--no-verify`, `--no-hooks` and `--no-pre-commit-hook` are forbidden;
  - never use bare `git stash`: the stash stack is shared with other worktrees.
- Shell on this Windows machine:
  - prefix node, npm and npx with `export PATH="/c/Program Files/nodejs:$PATH";`;
  - `rm` is denied: delete with `node -e "require('fs').unlinkSync('<path>')"`;
  - one action per Bash call, and no `cd` in a compound command.
- **Do not edit `src/lib/mdt/useRouteDoc.ts`.** Two other branches, #102 and #104, are editing it
  in parallel. This plan adds tests to `useRouteDoc.test.tsx` only.
- **The fixture is never re-encoded by our own encoder.** It is anonymised in place by
  `scripts/patch-fixture-name.mjs` and nothing else (see "Do not make the test circular" in the
  mdt-pipeline skill).
- **Two ports are fixed.** The e2e suite binds them with `reuseExistingServer: false`: 8787 for the
  relay, and the preview port in `e2e/urls.ts`. Another worktree running its e2e suite at the same
  moment makes the run fail with the port taken. That is not a test failure: wait, and run again.

## Files

| File | Change | Task |
| --- | --- | --- |
| `src/lib/mdt/__fixtures__/real-export-text.txt` | Create: the anonymised in-game export | 1 |
| `src/lib/mdt/__fixtures__/README.md` | Modify: what the new fixture holds | 1 |
| `src/lib/mdt/objects.test.ts` | Modify: the fixture guard (1); the encoder's tests (2) | 1, 2 |
| `src/lib/mdt/codec.test.ts` | Modify: the new fixture re-encodes to the game's bytes | 1 |
| `.claude/skills/testing/SKILL.md` | Modify: fixtures table (1); e2e list (3) | 1, 3 |
| `src/lib/mdt/objects.ts` | Modify: `noteToLua`, `objectToLua`, `objectsToLua` | 2 |
| `src/lib/mdt/useRouteDoc.test.tsx` | Modify: one integration `describe` | 2 |
| `.claude/skills/mdt-pipeline/SKILL.md` | Modify: *Never lose what we cannot edit* and the fixtures list | 2 |
| `e2e/text-objects.spec.ts` | Create: the end-to-end scenario | 3 |

---

### Task 1: The real export, anonymised, with a guard on what it holds

**Done by the controller, not a subagent.** The raw export carries Damien's character name and
realm. It stays in the session scratchpad and never enters the repository or a prompt.

**Files:**
- Create: `src/lib/mdt/__fixtures__/real-export-text.txt`
- Modify: `src/lib/mdt/__fixtures__/README.md`, `src/lib/mdt/objects.test.ts`,
  `src/lib/mdt/codec.test.ts`, `.claude/skills/testing/SKILL.md`

**What the export holds.** Murder Row (`currentDungeonIdx` 160), one empty pull, three objects:

| Key | Entry keys | `d` |
| --- | --- | --- |
| 1 | `tx`, `d`, `n` | 747.41…, -409.07…, 1, true, "pull this pack", "ff3030", 16, "CENTER", true |
| 2 | `tx`, `d`, `n` | 685.51…, -320.93…, 1, true, "plain text", "ffffff", 12, "LEFT" |
| 3 | `d`, `n` | 742.19…, -467.99…, 1, true, "plain note" |

It has no rotation (`d[10]`), no inline colour and no icon tag.

**Interfaces:**
- Produces, in `objects.test.ts`:
  - `texted: string`, the fixture's contents, or `''` when it is absent;
  - `runText`, which is `it`, or `it.skip` when the fixture is absent;
  - `textFixture()`, which returns
    `{ source: LuaTable, raw: LuaTable, objects: MdtObject[], entryOf(o): LuaTable, dOf(o): LuaTable, styled: MdtNote, plainText: MdtNote, plainNote: MdtNote }`.

- [ ] **Step 1: Copy the raw export to a scratch copy.** The raw file is
  `<scratchpad>/raw-text-export.txt`. Copy it to `<scratchpad>/text-export.txt` with `node -e`
  and `fs.copyFileSync`, so the raw file stays untouched until Damien deletes it.

- [ ] **Step 2: Anonymise the copy in place.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; node scripts/patch-fixture-name.mjs "text route" "<scratchpad>/text-export.txt"`

  Expected: one `'text'` line, and the `name` and `realm` lines rewritten to `Anon`. Do not paste
  this output in chat: its left-hand side is the original name.

- [ ] **Step 3: Check that the copy holds no identifying string.** Write a scratch script in the
  scratchpad. It decodes the copy with `pako.inflateRaw` and prints every top-level key, `text`,
  and `createdBy`. It also prints, for each `objects` entry, its keys and its `d` table. Read the
  output: the route name must be `text route`, the author `Anon`/`Anon`, and the object texts
  nothing personal. Record from it what Step 5 needs: the dungeon index, the number of pulls, and
  each object's keys and `d`.

- [ ] **Step 4: Move the anonymised copy into the repository.** Copy
  `<scratchpad>/text-export.txt` to `src/lib/mdt/__fixtures__/real-export-text.txt` with
  `fs.copyFileSync`.

- [ ] **Step 5: Write the guard test.** In `src/lib/mdt/objects.test.ts`:
  - the file's `ABOUTME:` lines now name three exports. Make them:
    `// ABOUTME: Tests reading a preset's drawn objects and rebuilding that table, against three real`
    and
    `// ABOUTME: in-game exports: five notes; freehand strokes and two arrows; MDT's text objects.`;
  - add `MdtObject` to the `import type` from `./objects`;
  - after the `drawn`/`runDrawn` block (line 31), add:

```ts
/** The export carrying MDT text objects: see `__fixtures__/README.md`. */
const textExport = path.join(__dirname, '__fixtures__', 'real-export-text.txt')
const texted = fs.existsSync(textExport) ? fs.readFileSync(textExport, 'utf8').trim() : ''
const runText = texted ? it : it.skip

/**
 * The text fixture, decoded afresh for each test, and its three notes of interest: the styled
 * text, the text left in MDT's default style, and the plain note. Each is told apart by its own
 * entry, never by its position, so a re-export in another order still finds them.
 */
function textFixture() {
  const source = decodeMdtString(texted).table
  const raw = asTable(source.get('objects'))!
  const objects = luaToObjects(source)
  const entryOf = (o: MdtObject) => asTable(raw.get(o.from!))!
  const dOf = (o: MdtObject) => asTable(entryOf(o).get('d'))!
  const notes = objects.filter((o): o is MdtNote => o.kind === 'note')
  const isText = (n: MdtNote) => entryOf(n).get('tx') === true
  const styled = notes.find((n) => isText(n) && dOf(n).get(9) === true)!
  const plainText = notes.find((n) => isText(n) && dOf(n).get(9) !== true)!
  const plainNote = notes.find((n) => !isText(n))!
  return { source, raw, objects, entryOf, dOf, styled, plainText, plainNote }
}

describe('real-export-text.txt — what the text tests rest on', () => {
  runText('holds a styled text, a text in the default style and a plain note', () => {
    const { styled, plainText, plainNote } = textFixture()
    expect(styled, 'a text object with a background').toBeDefined()
    expect(plainText, 'a text object with no background').toBeDefined()
    expect(plainNote, 'a note with no tx').toBeDefined()
  })

  runText('styles its styled text in every field but the rotation', () => {
    const { styled, plainText, dOf } = textFixture()
    const d = dOf(styled)
    expect(d.get(6)).not.toBe('ffffff')
    expect(d.get(7)).not.toBe(12)
    expect(['CENTER', 'RIGHT']).toContain(d.get(8))
    expect(d.get(9)).toBe(true)
    // Both texts are upright: MDT stores no angle for them. The encoder's tests add one.
    expect(d.has(10)).toBe(false)
    expect(dOf(plainText).has(10)).toBe(false)
  })

  runText('numbers its objects 1..n, as MDT writes them', () => {
    // The encoder's tests find an edited entry at its own key in the output. That holds because
    // nothing before it is deleted and MDT writes this table as a sequence.
    const { raw } = textFixture()
    const keys = [...raw.keys()]
    expect(keys).toEqual(keys.map((_, i) => i + 1))
  })
})
```

  In `src/lib/mdt/codec.test.ts`, after `In-game compatibility, with raid markers`, add the same
  proof for this fixture. The encoder's tests rest on it: they compare an edited entry's bytes with
  the source entry's, both encoded by `encodeCbor`.

```ts
/** The same proof for an export carrying MDT's text objects (`Modules/PresetText.lua:45-50`). */
describe('In-game compatibility, with text objects', () => {
  const fixture = path.join(__dirname, '__fixtures__', 'real-export-text.txt')
  const raw = fs.existsSync(fixture) ? fs.readFileSync(fixture, 'utf8').trim() : ''
  const run = raw ? it : it.skip

  run('decodes a string exported from MDT', () => {
    const decoded = decodeMdtString(raw)
    expect(decoded.format).toBe('mdt2')
    expect(decoded.deflate).toBe('raw')
    // The fixture's own facts, recorded in `__fixtures__/README.md`.
    const route = luaToRoute(decoded.table)
    expect(route.name).toBe('text route')
    expect(route.slug).toBe('murder-row')
    expect(route.pulls).toHaveLength(1)
    expect(route.objects).toHaveLength(3)
  })

  run("re-encodes CBOR byte for byte identical to the game's", () => {
    const original = pako.inflateRaw(
      Uint8Array.from(atob(raw.slice('!~MDT2~'.length)), (c) => c.charCodeAt(0)),
    )
    expect(toHex(encodeCbor(decodeMdtString(raw).table))).toBe(toHex(original))
  })
})
```

- [ ] **Step 6: Run the guard.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/mdt/objects.test.ts src/lib/mdt/codec.test.ts --reporter=verbose`

  Expected: PASS. The five new tests run, none is skipped, and the output is clean.

- [ ] **Step 7: Run the whole codec suite on the new fixture's neighbours.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/mdt --reporter=verbose`

  Expected: PASS and clean. A new fixture changes no other test.

- [ ] **Step 8: Document the fixture.**
  - **`src/lib/mdt/__fixtures__/README.md`:**
    - add `real-export-text.txt` to the opening list of fixtures;
    - add a section in the style of the markers and batch sections. It says why the fixture exists:
      the other fixtures carry no text object, and a hand-written `tx` entry would only test our
      reading of `PresetText.lua`. It names the MDT version (`addonVersion`) and the dungeon. It
      lists each object of the `objects` table with its kind and its `d`, its texts quoted.
  - **`.claude/skills/testing/SKILL.md`:** add a row to the "Testing what needs a WoW install"
    table:
    `| src/lib/mdt/__fixtures__/real-export-text.txt | objects.ts, useRouteDoc.ts, e2e/text-objects.spec.ts | MDT's text objects as the game stores them — tx, and colour, size, alignment and background in d[6..9] — and the only proof an edit made here keeps them |`

- [ ] **Step 9: Commit.**

```bash
git add src/lib/mdt/__fixtures__/real-export-text.txt src/lib/mdt/__fixtures__/README.md src/lib/mdt/objects.test.ts src/lib/mdt/codec.test.ts .claude/skills/testing/SKILL.md
git commit   # subject: "Add a real MDT export carrying text objects"
```

---

### Task 2: An edited note starts from a copy of its source entry

**Files:**
- Modify: `src/lib/mdt/objects.ts`: `objectsToLua` (lines 191-199), `noteToLua` (272-286),
  `objectToLua` (355-357)
- Test: `src/lib/mdt/objects.test.ts`, `src/lib/mdt/useRouteDoc.test.tsx`
- Modify: `.claude/skills/mdt-pipeline/SKILL.md`

**Interfaces:**
- Consumes, from Task 1 in `objects.test.ts`: `texted`, `runText`, `textFixture()`.
- Produces:
  - `noteToLua(note: MdtNote, base?: LuaTable): LuaTable` and
    `objectToLua(object: MdtObject, base?: LuaTable): LuaTable`, both module-private;
  - no change to any exported signature.

- [ ] **Step 1: Write the failing unit tests.** Add `encodeCbor` to the imports of
  `objects.test.ts` (`import { encodeCbor } from './cbor'`, next to the `import type` from
  `./cbor`). Add this `describe` after `objectsToLua — a moved object`:

```ts
describe('objectsToLua — an edited MDT text object, from a real export', () => {
  const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
  // Ten of MDT's units right and five down, as in `a moved object` above.
  const by = toPixels(10, -5)

  /** The output entry an edited object lands in: its own key, since nothing before it is deleted. */
  const emittedAt = (out: LuaTable, o: MdtObject) => asTable(out.get(o.from!))!

  runText('keeps a moved text object’s flags and style, and moves only its position', () => {
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    const beforeD = asTable(before.get('d'))!
    const moved = translateObject(styled, by)

    const out = objectsToLua(source, objects.map((o) => (o === styled ? moved : o)))
    const entry = emittedAt(out, styled)
    const d = asTable(entry.get('d'))!

    expect(entry).not.toBe(before)
    expect(entry.get('tx')).toBe(true)
    expect(entry.get('n')).toBe(true)
    // No key gained, none lost, none reordered: the entry's and its `d`'s.
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...d.keys()]).toEqual([...beforeD.keys()])
    expect(d.get(1)).toBeCloseTo((beforeD.get(1) as number) + 10, 6)
    expect(d.get(2)).toBeCloseTo((beforeD.get(2) as number) - 5, 6)
    for (const [key, value] of beforeD) if (key !== 1 && key !== 2) expect(d.get(key)).toBe(value)
  })

  runText('writes every field it did not move as MDT’s own bytes', () => {
    // Put the two moved numbers back, on a copy, and the entry must encode to the bytes of the one
    // MDT wrote. The comparison rebuilds nothing from the model, so it is not our encoder checked
    // against itself: `codec.test.ts` already proves `encodeCbor` reproduces the fixture's bytes.
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    const beforeD = asTable(before.get('d'))!
    const out = objectsToLua(source, objects.map((o) => (o === styled ? translateObject(styled, by) : o)))
    const entry = emittedAt(out, styled)

    const restored = new Map(entry).set('d', new Map(asTable(entry.get('d'))!).set(1, beforeD.get(1)!).set(2, beforeD.get(2)!))
    expect(toHex(encodeCbor(restored))).toBe(toHex(encodeCbor(before)))
  })

  runText('keeps a rewritten text object’s style, and rewrites only its text', () => {
    const { source, objects, entryOf, styled } = textFixture()
    const before = entryOf(styled)
    // An inline colour and an icon tag are characters of the text, and go out as they are.
    const text = '|cff00ff00rewritten|r {skull}'
    const rewritten = { ...styled, text }

    const out = objectsToLua(source, objects.map((o) => (o === styled ? rewritten : o)))
    const entry = emittedAt(out, styled)
    expect(asTable(entry.get('d'))!.get(5)).toBe(text)

    const restored = new Map(entry).set('d', new Map(asTable(entry.get('d'))!).set(5, asTable(before.get('d'))!.get(5)!))
    expect(toHex(encodeCbor(restored))).toBe(toHex(encodeCbor(before)))
  })

  runText('adds nothing to a moved text in the default style', () => {
    const { source, objects, entryOf, plainText } = textFixture()
    const before = entryOf(plainText)
    const out = objectsToLua(source, objects.map((o) => (o === plainText ? translateObject(plainText, by) : o)))
    const entry = emittedAt(out, plainText)

    expect(entry.get('tx')).toBe(true)
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([...asTable(before.get('d'))!.keys()])
  })

  runText.each([
    ['with a background', 'styled'],
    ['without one', 'plainText'],
  ] as const)('keeps the rotation of a moved text %s', (_, pick) => {
    // The fixture's texts are upright, so the angle is added here, where MDT stores it: `d[10]`, in
    // whole degrees (`Modules/PresetText.lua:45-50`). With no background, `d[9]` is missing and
    // the key stands past a gap.
    const fixture = textFixture()
    const text = fixture[pick]
    const before = fixture.entryOf(text)
    const beforeD = fixture.dOf(text).set(10, 30)

    const out = objectsToLua(fixture.source, fixture.objects.map((o) => (o === text ? translateObject(text, by) : o)))
    const d = asTable(emittedAt(out, text).get('d'))!
    expect(emittedAt(out, text)).not.toBe(before)
    expect(d.get(10)).toBe(30)
    expect([...d.keys()]).toEqual([...beforeD.keys()])
  })

  runText('keeps a moved plain note a plain note', () => {
    const { source, objects, entryOf, plainNote } = textFixture()
    const before = entryOf(plainNote)
    const out = objectsToLua(source, objects.map((o) => (o === plainNote ? translateObject(plainNote, by) : o)))
    const entry = emittedAt(out, plainNote)

    expect(entry.has('tx')).toBe(false)
    expect([...entry.keys()]).toEqual([...before.keys()])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([...asTable(before.get('d'))!.keys()])
  })

  runText('hands back every entry it did not edit by reference', () => {
    const { source, raw, objects, styled } = textFixture()
    const out = objectsToLua(source, objects.map((o) => (o === styled ? translateObject(styled, by) : o)))
    const emitted = [...out.values()]
    for (const o of objects) if (o !== styled) expect(emitted).toContain(raw.get(o.from!))
  })

  runText('leaves the source table as it was', () => {
    // `route.source` is read again on every export: a copy written through to it would change what
    // the next export compares against.
    const { source, raw, objects, styled, plainText } = textFixture()
    const snapshot = toHex(encodeCbor(raw))
    objectsToLua(
      source,
      objects.map((o) =>
        o === styled ? translateObject(styled, by) : o === plainText ? { ...plainText, text: 'rewritten' } : o,
      ),
    )
    expect(toHex(encodeCbor(raw))).toBe(snapshot)
  })
})
```

  In the existing `objectsToLua — what it refuses to touch` describe, add a test for decision 3
  of the design. It runs on the strokes fixture:

```ts
  runDrawn('builds a note from nothing when the entry it claims was read as a stroke', () => {
    // The model should never produce this. If it ever does, a stroke's `l` must not leak into a
    // note: the copy is only for an entry read as a note.
    const source = preset()
    const objects = luaToObjects(source)
    const stroke = objects.find((o) => o.kind === 'stroke')!
    const impostor: MdtNote = { kind: 'note', at: toPixels(300, -250), sublevel: 1, text: 'odd', from: stroke.from }

    const out = objectsToLua(source, objects.map((o) => (o === stroke ? impostor : o)))
    const entry = asTable(out.get(stroke.from!))!
    expect([...entry.keys()].sort()).toEqual(['d', 'n'])
    expect([...asTable(entry.get('d'))!.keys()]).toEqual([1, 2, 3, 4, 5])
  })
```

- [ ] **Step 2: Run them and watch them fail.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/mdt/objects.test.ts --reporter=verbose`

  Expected: FAIL. The two "keeps" tests on text objects fail on `entry.get('tx')` (undefined). The
  bytes tests fail on the hex comparison. The two rotation tests fail on `d.get(10)` (undefined). The "adds nothing" test fails on the keys. The
  "plain note" test may fail on key order, since MDT's own order can differ from `n, d`. The
  "by reference", "source" and "stroke" tests pass already: they guard what the change must not
  break. Note which fail, and why.

- [ ] **Step 3: Write the failing integration test.** In `src/lib/mdt/useRouteDoc.test.tsx`, after
  the `markedFixture` block (it ends with `unmarkedRef`, near line 300), add:

```ts
/**
 * A real MDT export carrying text objects: see `__fixtures__/README.md`. Mounted on its own
 * dungeon, which `luaToRoute` names, so `importRoute` accepts it.
 */
const textFixture = path.join(__dirname, '__fixtures__', 'real-export-text.txt')
const texted = fs.existsSync(textFixture) ? fs.readFileSync(textFixture, 'utf8').trim() : ''
const runText = texted ? it : it.skip
const textRoute = texted ? luaToRoute(decodeMdtString(texted).table) : undefined
if (textRoute) await loadDungeon(textRoute.slug, 'en')
const mountText = () => renderHook(() => useRouteDoc(textRoute!.slug, textRoute!.mdtIndex))
```

  At the end of the file, add:

```ts
describe('MDT text objects', () => {
  runText('exports a moved and a rewritten text object with their flags and style', () => {
    const { result } = mountText()
    // Imported, then adopted: an added note undone at once leaves every object carrying an id.
    act(() => {
      result.current.actions.importRoute(texted)
      result.current.actions.addObject(aNote('adopt'))
      result.current.actions.undo()
    })
    const entries = asTable(result.current.route.source!.get('objects'))!
    const isText = (o: MdtObject): o is MdtNote =>
      o.kind === 'note' && asTable(entries.get(o.from!))?.get('tx') === true
    const [moved, rewritten] = result.current.route.objects.filter(isText)
    expect(rewritten, 'the fixture should carry two text objects').toBeDefined()

    act(() => result.current.actions.moveObject(moved.id!, toPixels(10, -5)))
    act(() => result.current.actions.updateObject(rewritten.id!, { ...rewritten, text: 'rewritten' }))

    // What *Copy MDT string* hands MDT, read back.
    const copied = asTable(decodeMdtString(encodeMdtString(routeToLua(result.current.route))).table.get('objects'))!
    for (const [o, edited] of [
      [moved, 1],
      [rewritten, 5],
    ] as const) {
      const before = asTable(asTable(entries.get(o.from!))!.get('d'))!
      const entry = asTable(copied.get(o.from!))!
      const d = asTable(entry.get('d'))!
      expect(entry.get('tx')).toBe(true)
      for (const key of [6, 7, 8, 9, 10]) expect(d.get(key)).toEqual(before.get(key))
      expect(d.get(edited)).not.toEqual(before.get(edited))
    }
  })
})
```

- [ ] **Step 4: Run it and watch it fail.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/mdt/useRouteDoc.test.tsx -t "MDT text objects" --reporter=verbose`

  Expected: FAIL on `expect(entry.get('tx')).toBe(true)`, which receives `undefined`.

- [ ] **Step 5: Implement.** In `src/lib/mdt/objects.ts`:

  Replace the loop body's synthesising line in `objectsToLua` (line 195):

```ts
        const original = asRead.get(key)
        if (original && sameObject(object, original)) {
          out.set(next++, raw.get(key)!)
        } else {
          // An edited note is written over its own entry, so what we do not model — a text object's
          // `tx` and its style — goes back to MDT as MDT wrote it. Only an entry read as a note is a
          // note's to copy: anything else would lend it keys no note has.
          out.set(next++, objectToLua(object, original?.kind === 'note' ? asTable(raw.get(key)) : undefined))
        }
        continue
```

  Replace `noteToLua` (lines 272-286) and its comment:

```ts
/**
 * A note, in MDT's shape.
 *
 * Given `base`, the entry the note was read from, it writes over a copy of that entry. Only what
 * the model holds is written: position, sublevel and text. Everything else stays as MDT wrote it,
 * as MDT's own move does (`Modules/PresetText.lua:1493`). That covers a text object's `tx` and its
 * colour, size, alignment, background and rotation in `d[6..10]`, `shown`, and any key we do not
 * know. The copy is two new tables: the source is read again on every export and must not change.
 *
 * Without `base`, for a note created here, it writes the two keys MDT writes for a fresh note.
 * Coordinates are numbers at full precision, MDT's shape and not ours.
 */
function noteToLua(note: MdtNote, base?: LuaTable): LuaTable {
  const at = toMdtCoords(note.at.x, note.at.y)
  const baseD = base ? asTable(base.get('d')) : undefined
  const d: LuaTable = new Map(baseD)
  d.set(1, at.x)
  d.set(2, at.y)
  d.set(3, note.sublevel)
  if (!baseD) d.set(4, true)
  d.set(5, note.text)

  const obj: LuaTable = new Map(base)
  obj.set('n', true)
  obj.set('d', d)
  return obj
}
```

  Replace `objectToLua` (lines 355-357):

```ts
/** `base` is the entry an edited note was read from; a stroke is always built from nothing. */
function objectToLua(object: MdtObject, base?: LuaTable): LuaTable {
  return object.kind === 'note' ? noteToLua(object, base) : strokeToLua(object)
}
```

  In the `objectsToLua` doc comment (lines 155-173), change the first bullet so that it reads:

  > an entry some object claims through `from` is re-emitted **verbatim** when that object still
  > equals what `luaToObjects` read from it. When it does not, it is rebuilt: a note over a copy of
  > its own entry, a stroke from nothing;

  The line "the new entries are synthesised and appended" for objects with no `from` stays.

- [ ] **Step 6: Run both test files and see them pass.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run src/lib/mdt/objects.test.ts src/lib/mdt/useRouteDoc.test.tsx --reporter=verbose`

  Expected: PASS and clean. No test skipped among the `runText` ones. The existing
  `synthesises an entry whose object was modified, and only that entry` still passes: the copy is a
  new table.

- [ ] **Step 7: Update the pipeline skill.** In `.claude/skills/mdt-pipeline/SKILL.md`, section
  *Never lose what we cannot edit*, replace the sentences "an entry no object claims through its
  `from` index is re-emitted verbatim, and only an entry this app actually edited passes through
  the encoder." with:

  > an entry no object claims through its `from` index is re-emitted verbatim, and only an entry
  > this app actually edited passes through the encoder. Even then, an edited note is written over
  > a copy of its own entry: only its position, sublevel and text change. A text object therefore
  > keeps `tx` and its style in `d[6..10]` (`Modules/PresetText.lua:45-50`), as MDT's own move
  > keeps them (`:1493`). A stroke is rebuilt whole: MDT writes no stroke field the model does not
  > hold.

  In section 3, *Tests*, add a bullet after the batch one:

  > - **text objects actually exported from the game**, `__fixtures__/real-export-text.txt` —
  >   MDT's `tx` notes and their style, read by `objects.test.ts`, `useRouteDoc.test.tsx` and
  >   `e2e/text-objects.spec.ts`, which prove an edit made here keeps them.

- [ ] **Step 8: Typecheck and run the whole unit suite.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npm run typecheck`

  Expected: exit 0.

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx vitest run --reporter=verbose > <scratchpad>/unit.txt 2>&1`,
  then read the summary and search the file for `stderr` and `Warning`.

  Expected: every test passes, and the only lines outside test results are the ones the testing
  skill and the memory note `relay-vitest-noise-is-undocumented` record.

- [ ] **Step 9: Commit.**

```bash
git add src/lib/mdt/objects.ts src/lib/mdt/objects.test.ts src/lib/mdt/useRouteDoc.test.tsx .claude/skills/mdt-pipeline/SKILL.md
git commit   # subject: "Keep an MDT text object's style when it is edited here"
```

---

### Task 3: The end-to-end scenario

**Files:**
- Create: `e2e/text-objects.spec.ts`
- Modify: `.claude/skills/testing/SKILL.md`, the e2e list and the scenarios paragraph

**Interfaces:**
- Consumes:
  - the fixture from Task 1;
  - `decodeMdtString` from `src/lib/mdt/string.ts`, and `luaToObjects` and `MdtNote` from
    `src/lib/mdt/objects.ts`. Playwright loads both from a spec: checked while planning, with
    `npx playwright test --list` on a probe spec importing them;
  - `src/data/generated/dungeons.json`, which gives `{ slug, mdtIndex }` for each dungeon.
- Produces: nothing other tasks use.

- [ ] **Step 1: Write the spec.**

```ts
// ABOUTME: An MDT text object dragged here leaves in the copied MDT string with its style intact.
// ABOUTME: A real pointer on a real export's pin, the string read back by the app's own codec.

import fs from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { LuaTable } from '../src/lib/mdt/cbor'
import { luaToObjects, type MdtNote } from '../src/lib/mdt/objects'
import { decodeMdtString } from '../src/lib/mdt/string'

/** A real MDT export carrying a styled text, a text in the default style and a plain note. */
const EXPORT = fs.readFileSync('src/lib/mdt/__fixtures__/real-export-text.txt', 'utf8').trim()
const TABLE = decodeMdtString(EXPORT).table

/** The export's own dungeon, by the index MDT stored. */
const SLUG = (() => {
  const mdtIndex = Number((TABLE.get('value') as LuaTable).get('currentDungeonIdx'))
  const dungeons: { slug: string; mdtIndex: number }[] = JSON.parse(
    fs.readFileSync('src/data/generated/dungeons.json', 'utf8'),
  )
  return dungeons.find((d) => d.mdtIndex === mdtIndex)!.slug
})()

/** The notes as the map lists them, and which pin is the styled text: the one with a background. */
const ENTRIES = TABLE.get('objects') as LuaTable
const NOTES = luaToObjects(TABLE).filter((o): o is MdtNote => o.kind === 'note')
const entryOf = (n: MdtNote) => ENTRIES.get(n.from!) as LuaTable
const dOf = (entry: LuaTable) => entry.get('d') as LuaTable
const STYLED = NOTES.findIndex((n) => entryOf(n).get('tx') === true && dOf(entryOf(n)).get(9) === true)

async function importString(page: Page, slug: string, mdt: string) {
  await page.goto(`./#/d/${slug}/route`)
  await page.getByPlaceholder('Paste an MDT string here').fill(mdt)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
}

/** The MDT string the Copy button puts on the clipboard, once it has replaced whatever was there. */
async function copiedMdt(page: Page) {
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.getByRole('button', { name: 'Copy MDT string' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^!/)
  return page.evaluate(() => navigator.clipboard.readText())
}

test('a text object dragged here leaves in the MDT string with its flags and style', async ({ page }) => {
  expect(STYLED, 'the export should carry a styled text object').toBeGreaterThanOrEqual(0)
  await importString(page, SLUG, EXPORT)
  await expect(page.locator('[data-testid^="note-pin-"]')).toHaveCount(NOTES.length)

  // Until #106 lands, a preset's objects take a drag only once an edit has adopted them, and
  // drawing a line is one.
  const strokes = await page.locator('[data-testid^="stroke-"]').count()
  await page.getByRole('button', { name: 'Line', exact: true }).click()
  const surface = (await page.getByTestId('draw-surface').boundingBox())!
  const start = { x: surface.x + surface.width * 0.1, y: surface.y + surface.height * 0.9 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 60, start.y - 20, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('[data-testid^="stroke-"]')).toHaveCount(strokes + 1)

  // Under Select, the pin is a handle. Grab its disc: the first twenty pixels of the button.
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  const pin = page.getByTestId(`note-pin-${STYLED}`)
  const before = (await pin.boundingBox())!
  await page.mouse.move(before.x + 10, before.y + 10)
  await page.mouse.down()
  await page.mouse.move(before.x - 70, before.y + 50, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await pin.boundingBox())!.x).toBeLessThan(before.x - 40)

  const source = dOf(entryOf(NOTES[STYLED]))
  const out = decodeMdtString(await copiedMdt(page)).table.get('objects') as LuaTable
  const entry = [...out.values()]
    .map((v) => v as LuaTable)
    .find((e) => e.get('tx') === true && dOf(e).get(5) === source.get(5))
  expect(entry, 'the dragged text should leave as a text object').toBeDefined()
  const d = dOf(entry!)
  expect([...d.keys()]).toEqual([...source.keys()])
  expect(d.get(1)).not.toBe(source.get(1))
  for (const key of [3, 4, 5, 6, 7, 8, 9, 10]) expect(d.get(key)).toEqual(source.get(key))
})
```

  The line is drawn near the map's bottom-left corner so that it lies away from the text, which
  stands near the right edge: that is also why the drag goes left. If the
  pin of `STYLED` lies there, or outside the window at 1280 × 720, move `start`: the pin must stay
  free to grab. That is a fact about the fixture, checked by eye on the first run.

- [ ] **Step 2: Watch it fail against the encoder as it stood before Task 2.** Overwrite the fixed
  encoder with Task 1's version. `<task-1-sha>` is Task 1's commit:
  `git log --format=%h -n 1 -- src/lib/mdt/__fixtures__/real-export-text.txt`.

  Run: `git show <task-1-sha>:src/lib/mdt/objects.ts > src/lib/mdt/objects.ts`

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/text-objects.spec.ts > <scratchpad>/e2e-red.txt 2>&1`

  Expected: FAIL on "the dragged text should leave as a text object". The entry left without
  `tx`. A failure anywhere earlier (pin count, line, drag) is a fault of the test itself: fix it
  before going on.

  Then restore the fixed encoder: `git checkout HEAD -- src/lib/mdt/objects.ts`, followed by
  `git diff --stat`. Expected: no change listed for `objects.ts`.

- [ ] **Step 3: Run it against the fixed encoder.**

  Run: `export PATH="/c/Program Files/nodejs:$PATH"; npx playwright test e2e/text-objects.spec.ts > <scratchpad>/e2e-green.txt 2>&1`

  Expected: 1 passed. Run it three times in a row: a scenario that needs a retry is a bug report
  (`playwright.config.ts`).

- [ ] **Step 4: Update the testing skill.** In `.claude/skills/testing/SKILL.md`:
  - add `e2e/text-objects.spec.ts` to the list of spec files, in alphabetical order, after
    `e2e/seasons.spec.ts` and before `e2e/session.spec.ts`. That list opens *The end-to-end
    suite* section;
  - in the end-to-end row of the coverage table, before "— plus one smoke test", add: "; a text
    object of a real MDT export, dragged under *Select*, leaving in the copied MDT string with
    its `tx` flag and its style in place".

- [ ] **Step 5: Commit.**

```bash
git add e2e/text-objects.spec.ts .claude/skills/testing/SKILL.md
git commit   # subject: "Prove end to end that a dragged MDT text object keeps its style"
```

---

### Task 4: Whole-branch verification and the pull request

**Done by the controller.**

- [ ] `npm run typecheck`: exit 0.
- [ ] `npx vitest run --reporter=verbose`: all pass, and the output is clean apart from the lines
  already recorded.
- [ ] `npm run build`: exit 0.
- [ ] `npm run test:e2e > <scratchpad>/e2e-all.txt 2>&1`: every scenario passes. Read the file for
  the relay line the testing skill records.
- [ ] Merge `main` in if it moved, never by rebasing. Then run the suites again.
- [ ] Push, then open the pull request to `main`. Its body carries:
  - `Closes #57`;
  - what changed, and why;
  - the tests;
  - the follow-ups #112 and #113;
  - the in-game check from the design. The tests prove serialisation, not acceptance by the
    client.
- [ ] Bind the PR with the ccd_pr tools, and read its CI. Never merge it, and never enable
  auto-merge.
