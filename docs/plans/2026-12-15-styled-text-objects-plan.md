# MDT text objects drawn as styled text — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** an MDT text object shows on the map as the styled label it is in game, in place of a note
pin, and can still be selected, moved, rewritten and deleted.

**Architecture:** `luaToObjects` reads the style into an optional `style` field of the note, which
the encoder never writes. A new `TextLayer`, HTML inside the map's transformed canvas, draws every
note that has one; `NoteLayer` keeps the others. `parseTextRuns` splits a text into coloured runs.

**Tech Stack:** TypeScript, React 19, Tailwind 4, Vitest 4 (node and jsdom), Playwright 1.62
(Chromium), `@fontsource/archivo-narrow` 5.3.1.

**Spec:** [`docs/plans/2026-12-15-styled-text-objects-design.md`](2026-12-15-styled-text-objects-design.md).
Read it first: it carries the decisions and their reasons, and this plan does not repeat them.

## Global Constraints

- Read `.claude/skills/mdt-pipeline/SKILL.md`, `.claude/skills/testing/SKILL.md` and
  `.claude/skills/i18n/SKILL.md` before touching what they cover.
- TDD: every test is watched failing before the code that makes it pass.
- Pristine output: run Vitest with `--reporter=verbose`, since its default reporter hides the
  console output of tests that pass.
- Every code file starts with two `ABOUTME: ` lines. Comments describe the code as it is, never its
  history.
- Code, comments, commits and docs in English. An interface string goes into both `en.ts` and
  `fr.ts`.
- Commit style: imperative subject, no `feat:` prefix, a body saying why. The last line is
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Stage files by name, never with `-u` or `-A`. `--no-verify` and its variants are forbidden.
- Shell on this Windows machine: prefix node, npm and npx with
  `export PATH="/c/Program Files/nodejs:$PATH";`. `rm` is denied. One action per Bash call.
- **Do not edit `src/lib/mdt/useRouteDoc.ts`:** #102 and #104 do.
- **The fixture is never rewritten.** A test that needs another style changes a decoded copy.
- The e2e ports are fixed and shared with other worktrees: a taken port is not a test failure.

## Files

| File | Change | Task |
| --- | --- | --- |
| `src/lib/mdt/textRuns.ts`, `textRuns.test.ts` | Create: inline colours | 1 |
| `src/lib/mdt/objects.ts`, `objects.test.ts` | Modify: the style, and an emptied text left out | 1 |
| `src/lib/mdt/useRouteDoc.test.tsx` | Modify: a guest reads the style | 1 |
| `.claude/skills/mdt-pipeline/SKILL.md` | Modify: what the model holds, what the export drops | 1 |
| `package.json`, `package-lock.json`, `NOTICE.md` | Modify: the font | 2 |
| `src/components/map/TextLayer.tsx`, `TextLayer.test.tsx` | Create: the layer | 2 |
| `src/components/map/DungeonMap.tsx`, `DungeonMap.test.tsx` | Modify: mount it, and keep texts out of `NoteLayer` | 2 |
| `src/components/route/ObjectEditor.tsx`, `ObjectEditor.test.tsx`, `src/lib/i18n/{en,fr}.ts` | Modify: the field's label | 2 |
| `e2e/text-objects.spec.ts` | Modify: the scenarios of the spec | 3 |
| `README.md`, `.claude/skills/testing/SKILL.md` | Modify: what a reader and a tester need | 3 |

---

### Task 1: Read the style and the inline colours, and leave an emptied text out

**Files:**
- Create: `src/lib/mdt/textRuns.ts`, `src/lib/mdt/textRuns.test.ts`
- Modify: `src/lib/mdt/objects.ts`, `src/lib/mdt/objects.test.ts`,
  `src/lib/mdt/useRouteDoc.test.tsx`, `.claude/skills/mdt-pipeline/SKILL.md`

**Interfaces produced:**

```ts
// textRuns.ts
export interface TextRun { text: string; color?: string }
export function parseTextRuns(text: string): TextRun[]
export function hasVisibleText(text: string): boolean

// objects.ts
export interface MdtTextStyle {
  color: string
  size: number
  align: 'left' | 'center' | 'right'
  background: boolean
  rotation: number
}
export interface MdtNote { /* … */ style?: MdtTextStyle }
export type MdtText = MdtNote & { style: MdtTextStyle }
export const isTextObject: (o: MdtObject) => o is MdtText
export const isBlankText: (text: MdtText) => boolean
```

- [ ] **Step 1: Write the failing parser tests** in `src/lib/mdt/textRuns.test.ts`.

```ts
// ABOUTME: Tests the inline colours of an MDT text object, against the rules of MDT's own parser.
// ABOUTME: `Modules/PresetText.lua:91-125` in MDT, read at ptr-12.2.

import { describe, expect, it } from 'vitest'
import { hasVisibleText, parseTextRuns } from './textRuns'

describe('parseTextRuns', () => {
  it('gives plain text as one run with no colour of its own', () => {
    expect(parseTextRuns('pull this pack')).toEqual([{ text: 'pull this pack' }])
    expect(parseTextRuns('')).toEqual([])
  })

  it('colours what stands between a code and its end, and ignores the alpha', () => {
    expect(parseTextRuns('Kick |cff1EFF00Bolt|r first')).toEqual([
      { text: 'Kick ' },
      { text: 'Bolt', color: '1eff00' },
      { text: ' first' },
    ])
    expect(parseTextRuns('|c00ff8000lust|r')).toEqual([{ text: 'lust', color: 'ff8000' }])
  })

  it('colours to the end when nothing closes the code', () => {
    expect(parseTextRuns('then |cffff8000lust')).toEqual([{ text: 'then ' }, { text: 'lust', color: 'ff8000' }])
  })

  it('replaces a colour by one inside it, and goes back to none at the first end', () => {
    // MDT holds one current colour, not a stack: `|r` clears it.
    expect(parseTextRuns('|cffff0000a|cff00ff00b|rc')).toEqual([
      { text: 'a', color: 'ff0000' },
      { text: 'b', color: '00ff00' },
      { text: 'c' },
    ])
  })

  it('keeps line breaks in the run that holds them', () => {
    expect(parseTextRuns('one\n|cffff0000two\nthree|r')).toEqual([
      { text: 'one\n' },
      { text: 'two\nthree', color: 'ff0000' },
    ])
  })

  it('shows a doubled pipe, the way the game stores a typed one, as one', () => {
    expect(parseTextRuns('left || right')).toEqual([{ text: 'left | right' }])
    // The first pipe escapes the second, so what follows is no colour code.
    expect(parseTextRuns('||cffff0000red')).toEqual([{ text: '|cffff0000red' }])
  })

  it('leaves what is no code as it is written', () => {
    expect(parseTextRuns('a | b')).toEqual([{ text: 'a | b' }])
    expect(parseTextRuns('|cffxyz000no')).toEqual([{ text: '|cffxyz000no' }])
    expect(parseTextRuns('{skull} first {spell:1234}')).toEqual([{ text: '{skull} first {spell:1234}' }])
    expect(parseTextRuns('ends on |')).toEqual([{ text: 'ends on |' }])
  })
})

describe('hasVisibleText', () => {
  it('is true as soon as one character shows', () => {
    expect(hasVisibleText('a')).toBe(true)
    expect(hasVisibleText('  |cffff0000x|r  ')).toBe(true)
    expect(hasVisibleText('{skull}')).toBe(true)
  })

  it('is false for nothing, for spaces and for colour codes alone', () => {
    expect(hasVisibleText('')).toBe(false)
    expect(hasVisibleText(' \n\t ')).toBe(false)
    expect(hasVisibleText('|cffff0000 |r')).toBe(false)
  })
})
```

- [ ] **Step 2: Run it and watch it fail.**
  `npx vitest run --project app src/lib/mdt/textRuns.test.ts --reporter=verbose`.
  Expected: FAIL, `./textRuns` cannot be resolved.

- [ ] **Step 3: Write `src/lib/mdt/textRuns.ts`.**

```ts
// ABOUTME: Splits an MDT text object's words into runs, each in the inline colour it is drawn in.
// ABOUTME: The rules are those of MDT's own parser, so a text reads here as it does in game.

/** Consecutive characters of one colour. With no `color`, the text's own colour applies. */
export interface TextRun {
  text: string
  /** Six hex digits, in lower case and without a hash. */
  color?: string
}

/**
 * In order: a colour code, with its alpha skipped; the end of a colour; an escaped pipe; anything
 * up to the next pipe; a lone pipe, which is text. The order is what keeps the two pipes of an
 * escape from opening a code.
 */
const TOKEN = /\|c[0-9a-fA-F]{2}([0-9a-fA-F]{6})|(\|r)|(\|\|)|[^|]+|\|/g

/**
 * A text's runs, as `parseRichText` reads them (`Modules/PresetText.lua:91-125`): one current
 * colour and no stack, so a code inside another replaces it and the first `|r` clears it.
 *
 * `||` shows as `|`: it is how the game's edit box stores a pipe somebody typed. Icon tags such as
 * `{skull}` stay as written, as MDT leaves a tag it does not know.
 */
export function parseTextRuns(text: string): TextRun[] {
  const runs: TextRun[] = []
  let color: string | undefined
  for (const [token, opened, closed, pipe] of text.matchAll(TOKEN)) {
    if (opened) color = opened.toLowerCase()
    else if (closed) color = undefined
    else {
      const shown = pipe ? '|' : token
      const last = runs[runs.length - 1]
      if (last && last.color === color) last.text += shown
      else runs.push(color ? { text: shown, color } : { text: shown })
    }
  }
  return runs
}

/** Whether anything of a text shows: spaces and colour codes alone do not (`:167-172`). */
export function hasVisibleText(text: string): boolean {
  return parseTextRuns(text).some((run) => /\S/.test(run.text))
}
```

- [ ] **Step 4: Run it and watch it pass.** Same command. Expected: PASS.

- [ ] **Step 5: Write the failing model tests** in `src/lib/mdt/objects.test.ts`. Add
  `isTextObject` to the imports from `./objects`, and this `describe` after the one named
  `luaToObjects — notes, from a real export`:

```ts
describe('luaToObjects — the style of a text object, from a real export', () => {
  /** The style read once `edit` has changed the styled text's real `d`. */
  const styleAfter = (edit: (d: LuaTable) => void) => {
    const { source, styled, dOf } = textFixture()
    edit(dOf(styled))
    const read = luaToObjects(source).find((o) => o.from === styled.from)!
    return read.kind === 'note' ? read.style : undefined
  }

  runText('reads what the author set', () => {
    expect(textFixture().styled.style).toEqual({
      color: 'ff3030',
      size: 16,
      align: 'center',
      background: true,
      rotation: 0,
    })
  })

  runText('reads MDT’s default style', () => {
    expect(textFixture().plainText.style).toEqual({
      color: 'ffffff',
      size: 12,
      align: 'left',
      background: false,
      rotation: 0,
    })
  })

  runText('gives a plain note no style, not even an empty one', () => {
    const { plainNote, styled } = textFixture()
    expect('style' in plainNote).toBe(false)
    expect(isTextObject(plainNote)).toBe(false)
    expect(isTextObject(styled)).toBe(true)
  })

  // MDT's own fallbacks and bounds (`Modules/PresetText.lua:55-81`): a string can hold anything.
  runText.each([
    ['a colour that is not one', 6, 'red', { color: 'ffffff' }],
    ['a missing colour', 6, undefined, { color: 'ffffff' }],
    ['a colour in capitals', 6, 'A335EE', { color: 'a335ee' }],
    ['a missing size', 7, undefined, { size: 12 }],
    ['a null size', 7, null, { size: 12 }],
    ['a size written as a string', 7, '20', { size: 20 }],
    ['a size under the smallest', 7, 2, { size: 6 }],
    ['a size over the largest', 7, 400, { size: 48 }],
    ['an alignment to the right', 8, 'RIGHT', { align: 'right' }],
    ['an unknown alignment', 8, 'JUSTIFY', { align: 'left' }],
    ['a background that is not true', 9, 1, { background: false }],
    ['a rotation', 10, 30, { rotation: 30 }],
    ['a rotation the other way', 10, -30, { rotation: 330 }],
    ['a full turn', 10, 360, { rotation: 0 }],
    ['a rotation past a full turn', 10, 400, { rotation: 0 }],
    ['a rotation that is no number', 10, NaN, { rotation: 0 }],
  ] as const)('reads %s as MDT does', (_, key, value, expected) => {
    const style = styleAfter((d) => void (value === undefined ? d.delete(key) : d.set(key, value)))
    expect(style).toMatchObject(expected)
  })
})
```

  And this one inside `objectsToLua — an edited MDT text object, from a real export`:

```ts
  runText('leaves out a text emptied here, and closes the gap it leaves', () => {
    const { source, raw, objects, styled } = textFixture()
    for (const text of ['', '  \n', '|cffff0000 |r']) {
      const out = objectsToLua(source, objects.map((o) => (o === styled ? { ...styled, text } : o)))
      expect([...out.keys()]).toEqual([1, 2])
      // The two left are the source's own entries, untouched.
      expect([...out.values()]).toEqual(
        objects.filter((o) => o !== styled).map((o) => raw.get(o.from!)),
      )
    }
  })

  runText('hands back a blank text nobody touched', () => {
    // MDT writes none, but an entry this app did not edit goes back as it came: the older rule wins.
    const fixture = textFixture()
    fixture.dOf(fixture.styled).set(5, '')
    const out = objectsToLua(fixture.source, luaToObjects(fixture.source))
    expect([...out.values()]).toContain(fixture.entryOf(fixture.styled))
  })

  runText('keeps a plain note emptied here: an empty pin is still a pin', () => {
    const { source, objects, plainNote } = textFixture()
    const out = objectsToLua(source, objects.map((o) => (o === plainNote ? { ...plainNote, text: '' } : o)))
    expect(out.size).toBe(3)
    expect(asTable(emittedAt(out, plainNote).get('d'))!.get(5)).toBe('')
  })
```

- [ ] **Step 6: Run it and watch it fail.**
  `npx vitest run --project app src/lib/mdt/objects.test.ts --reporter=verbose`.
  Expected: FAIL. `style` is `undefined`, `isTextObject` is not a function, and the emptied text is
  still in the output. *hands back a blank text nobody touched* and *keeps a plain note emptied
  here* pass already: they pin what must not change.

- [ ] **Step 7: Read the style in `src/lib/mdt/objects.ts`.**

  Import: `import { hasVisibleText } from './textRuns'`.

  In the file's header, replace the sentence `The model holds none of them; \`objectsToLua\` keeps
  them.` with `The model reads them as \`style\` and never writes them: \`objectsToLua\` keeps the
  entry's own.`

  Before `MdtNote`:

```ts
/**
 * How MDT draws a text object. Read from the preset and never written back: nothing here edits it,
 * and `noteToLua` writes an edited note over a copy of its own entry, style included.
 */
export interface MdtTextStyle {
  /** Six hex digits, in lower case and without a hash. */
  color: string
  /** The font's height in MDT's units, 6 to 48. */
  size: number
  /** The side of the text that `at` marks: it is the top of the upright text on this side. */
  align: 'left' | 'center' | 'right'
  background: boolean
  /** Degrees counter-clockwise around the text's centre, from 0 up to 360. */
  rotation: number
}
```

  In `MdtNote`, after `text`:

```ts
  /** Present when the note is one of MDT's text objects, which the map draws as styled text. */
  style?: MdtTextStyle
```

  After `MdtObject`:

```ts
/** A note MDT draws as styled text rather than as a pin. */
export type MdtText = MdtNote & { style: MdtTextStyle }

export const isTextObject = (o: MdtObject): o is MdtText => o.kind === 'note' && o.style !== undefined

/**
 * Whether a text object shows nothing. MDT deletes such a text when its editor closes
 * (`Modules/PresetText.lua:457-481`). Here it stays in the document, where an undo finds it, and
 * counts as deleted: the map does not draw it and `objectsToLua` leaves it out.
 */
export const isBlankText = (text: MdtText): boolean => !hasVisibleText(text.text)
```

  After `intKeys`:

```ts
/** What Lua's `tonumber` gives for a stored value, which a hand-made string can make anything. */
const toNumber = (v: LuaValue | undefined): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isNaN(n) ? undefined : n
}

/** A text object's style, with MDT's own bounds and fallbacks (`Modules/PresetText.lua:10-81`). */
function readTextStyle(d: LuaTable): MdtTextStyle {
  const color = d.get(6)
  const align = d.get(8)
  const rotation = toNumber(d.get(10)) ?? 0
  return {
    color: typeof color === 'string' && HEX_COLOUR.test(color) ? color.toLowerCase() : 'ffffff',
    size: Math.min(48, Math.max(6, toNumber(d.get(7)) ?? 12)),
    align: align === 'CENTER' ? 'center' : align === 'RIGHT' ? 'right' : 'left',
    background: d.get(9) === true,
    rotation: Math.abs(rotation) <= 360 ? (rotation + 360) % 360 : 0,
  }
}
```

  `HEX_COLOUR` is the stroke's own pattern, named once above `luaToObjects` and used by both:
  `const HEX_COLOUR = /^[0-9a-fA-F]{6}$/`.

  In `luaToObjects`, the note's `push` gains, after `text`:

```ts
        ...(obj.get('tx') === true ? { style: readTextStyle(d) } : {}),
```

  In `objectsToLua`, the claimed branch becomes:

```ts
        if (original && sameObject(object, original)) {
          out.set(next++, raw.get(key)!)
        } else if (isTextObject(object) && isBlankText(object)) {
          // Emptied here, which is how a text is deleted in MDT's editor.
          continue
        } else {
```

  Its doc comment gains, after the verbatim rule: `A text object emptied here is a deletion too, as
  it is in MDT's own editor.` `sameObject`'s gains: `A text's style is not compared: nothing here
  edits it.`

- [ ] **Step 8: Run both files and watch them pass.** Expected: PASS, with the #57 tests unchanged.

- [ ] **Step 9: Write the guest's test** in `useRouteDoc.test.tsx`, inside `describe('MDT text
  objects')`.

```ts
  runText('shows a guest the host’s texts in their style, before and after an edit adopts them', async () => {
    const host = mountText()
    act(() => void host.result.current.actions.importRoute(texted))
    act(() => host.result.current.joinRoom('TEXTSTYLE', 'host'))
    const guest = mountText()
    act(() => guest.result.current.joinRoom('TEXTSTYLE', 'guest'))

    const stylesOf = (route: Route) => route.objects.map((o) => (o.kind === 'note' ? o.style : undefined))
    const expected = luaToObjects(decodeMdtString(texted).table).map((o) => (o as MdtNote).style)
    expect(expected.filter(Boolean)).toHaveLength(2)
    await waitFor(() => expect(stylesOf(guest.result.current.route)).toEqual(expected))
    expect(guest.result.current.route.objects.every((o) => o.id == null)).toBe(true)

    // The host's first edit puts every object into the document, style and all.
    act(() => void host.result.current.actions.addObject(aLine()))
    await waitFor(() => expect(guest.result.current.route.objects).toHaveLength(expected.length + 1))
    expect(guest.result.current.route.objects.every((o) => o.id != null)).toBe(true)
    expect(stylesOf(guest.result.current.route)).toEqual([...expected, undefined])

    // Rewriting one keeps its style on both sides.
    const text = guest.result.current.route.objects.find((o): o is MdtNote => o.kind === 'note' && o.style != null)!
    act(() => guest.result.current.actions.updateObject(text.id!, { ...text, text: 'theirs' }))
    await waitFor(() =>
      expect(objectById(host.result.current.route, text.id!)).toMatchObject({ text: 'theirs', style: text.style }),
    )
    host.unmount()
    guest.unmount()
  })

  runText('brings an emptied text back with one undo', () => {
    const { result } = mountText()
    act(() => {
      result.current.actions.importRoute(texted)
      result.current.actions.addObject(aNote('adopt'))
      result.current.actions.undo()
    })
    const text = result.current.route.objects.find((o): o is MdtNote => o.kind === 'note' && o.style != null)!
    const exported = () => luaToObjects(routeToLua(result.current.route)).map((o) => (o as MdtNote).text)
    expect(exported()).toContain(text.text)

    act(() => result.current.actions.updateObject(text.id!, { ...text, text: '' }))
    expect(exported()).not.toContain(text.text)
    expect(exported()).toHaveLength(2)

    act(() => result.current.actions.undo())
    expect(exported()).toContain(text.text)
    expect(objectById(result.current.route, text.id!)).toMatchObject({ text: text.text, style: text.style })
  })
```

  These pass as soon as step 7 is in. Prove each can fail: drop the `style` line from
  `luaToObjects` and run them, put it back, then drop the `isBlankText` branch and run them, and put
  it back.

- [ ] **Step 10: Update `.claude/skills/mdt-pipeline/SKILL.md`,** *Never lose what we cannot edit*.
  After the sentence that ends `as MDT's own move keeps them (\`:1493\`).`, add: `The model reads
  that style as \`MdtNote.style\`, for the map to draw, and never writes it. A text emptied here is
  left out of the export, since that is how MDT's editor deletes one.`

- [ ] **Step 11: Typecheck and commit.** `npm run typecheck`, then the files by name. Subject:
  `Read the style of MDT's text objects, and treat an emptied one as deleted`.

---

### Task 2: Draw them

**Files:**
- Create: `src/components/map/TextLayer.tsx`, `src/components/map/TextLayer.test.tsx`
- Modify: `package.json`, `package-lock.json`, `NOTICE.md`, `src/components/map/DungeonMap.tsx`,
  `src/components/map/DungeonMap.test.tsx`, `src/components/route/ObjectEditor.tsx`,
  `src/components/route/ObjectEditor.test.tsx`, `src/lib/i18n/en.ts`, `src/lib/i18n/fr.ts`

**Interfaces consumed:** `MdtText`, `isTextObject`, `isBlankText`, `parseTextRuns` (Task 1);
`useObjectDrag(scale, onMove)`; `MAP_SCALE`.

**Interfaces produced:**

```ts
export default function TextLayer(props: {
  texts: MdtText[]
  scale?: number
  selectedId?: string | null
  onSelect?: (id: string) => void
  onMove?: (id: string, by: Point) => void
}): JSX.Element
```

Each text is `data-testid="map-text-<index>"`, with `data-selected="true"` when selected. The index
is the text's place in `texts`, hidden ones counted.

- [ ] **Step 1: Install the font.**
  `npm install @fontsource/archivo-narrow@5.3.1`. Check that the diff of `package.json` is that one
  dependency.

- [ ] **Step 2: Write the failing layer tests** in `src/components/map/TextLayer.test.tsx`.

```tsx
// ABOUTME: Tests the map's text objects: their runs, their style, and what the pointer does to them.
// ABOUTME: jsdom lays nothing out, so a style is read here and its effect in e2e/text-objects.spec.ts.

// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MAP_SCALE } from '../../lib/geometry'
import type { MdtText, MdtTextStyle } from '../../lib/mdt/objects'
import { renderEn } from '../../test/render'
import TextLayer from './TextLayer'

afterEach(cleanup)

beforeAll(() => {
  // jsdom implements neither method, and a confirmed drag calls both.
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
})

const DEFAULT_STYLE: MdtTextStyle = { color: 'ffffff', size: 12, align: 'left', background: false, rotation: 0 }

const text = (words: string, style: Partial<MdtTextStyle> = {}, id?: string): MdtText => ({
  kind: 'note',
  at: { x: 100, y: 200 },
  sublevel: 1,
  text: words,
  style: { ...DEFAULT_STYLE, ...style },
  ...(id ? { id } : {}),
})

const box = (index = 0) => screen.getByTestId(`map-text-${index}`)

describe('TextLayer — the style', () => {
  it('writes a text at its point, in its colour and at its size in map pixels', () => {
    renderEn(<TextLayer texts={[text('pull this pack', { color: 'ff3030', size: 16 })]} />)
    expect(box().textContent).toBe('pull this pack')
    expect(box().style.left).toBe('100px')
    expect(box().style.top).toBe('200px')
    expect(box().style.color).toBe('rgb(255, 48, 48)')
    expect(parseFloat(box().style.fontSize)).toBeCloseTo(16 * MAP_SCALE, 4)
  })

  it('gives a part of the text its own colour, and leaves the rest to the text', () => {
    renderEn(<TextLayer texts={[text('Kick |cff1eff00Bolt|r first\nthen {skull}')]} />)
    expect(box().textContent).toBe('Kick Bolt first\nthen {skull}')
    expect(screen.getByText('Bolt').style.color).toBe('rgb(30, 255, 0)')
    expect(box().querySelectorAll('span')).toHaveLength(3)
    expect([...box().querySelectorAll('span')].filter((s) => s.style.color)).toHaveLength(1)
  })

  it('draws a background only under a text that has one', () => {
    renderEn(<TextLayer texts={[text('with', { background: true }), text('without')]} />)
    expect(box(0).style.background).toContain('rgba(0, 0, 0, 0.6)')
    expect(box(1).style.background).toBe('')
    // MDT pads a text by 2 units, and by 3 when it has a background.
    expect(parseFloat(box(0).style.padding)).toBeCloseTo(3 * MAP_SCALE, 4)
    expect(parseFloat(box(1).style.padding)).toBeCloseTo(2 * MAP_SCALE, 4)
  })

  it.each([
    ['left', '0%', -2],
    ['center', '-50%', 0],
    ['right', '-100%', 2],
  ] as const)('hangs a text aligned %s by that side, its padding outside the point', (align, share, units) => {
    renderEn(<TextLayer texts={[text('words', { align })]} />)
    expect(box().style.textAlign).toBe(align)
    const [, percent, padding, up] = box().style.transform.match(
      /^translate\(calc\((-?[\d.]+%) \+ (-?[\d.]+)px\), (-?[\d.]+)px\)/,
    )!
    expect(percent).toBe(share)
    expect(Number(padding)).toBeCloseTo(units * MAP_SCALE, 4)
    expect(Number(up)).toBeCloseTo(-2 * MAP_SCALE, 4)
  })

  it('turns a text the other way from CSS, which turns clockwise', () => {
    renderEn(<TextLayer texts={[text('tilted', { rotation: 30 })]} />)
    expect(box().style.transform).toMatch(/rotate\(-30deg\)$/)
  })
})

describe('TextLayer — an emptied text', () => {
  it('is not drawn, and the others keep their index', () => {
    renderEn(<TextLayer texts={[text('', {}, 'a'), text('|cffff0000 |r', {}, 'b'), text('words', {}, 'c')]} />)
    expect(screen.queryByTestId('map-text-0')).toBeNull()
    expect(screen.queryByTestId('map-text-1')).toBeNull()
    expect(box(2).textContent).toBe('words')
  })

  it('keeps its frame while it is selected, with room to be seen', () => {
    renderEn(<TextLayer texts={[text('', {}, 'a')]} selectedId="a" />)
    expect(box().dataset.selected).toBe('true')
    expect(box().style.minWidth).toBe('1em')
    expect(box().style.minHeight).toBe('1em')
  })
})

describe('TextLayer — the pointer', () => {
  it('lets every press through when no tool can act on a text', () => {
    const { container } = renderEn(<TextLayer texts={[text('words', {}, 'a')]} />)
    expect(container.firstElementChild!.className).toContain('pointer-events-none')
    expect(box().tagName).toBe('DIV')
    expect(box().className).not.toContain('pointer-events-auto')
  })

  it('selects a text on a click, and marks the selected one', () => {
    const picked: string[] = []
    renderEn(
      <TextLayer
        texts={[text('one', {}, 'a'), text('two', {}, 'b')]}
        selectedId="b"
        onSelect={(id) => picked.push(id)}
        onMove={() => {}}
      />,
    )
    expect(box(0).className).toContain('pointer-events-auto')
    fireEvent.click(box(0))
    expect(picked).toEqual(['a'])
    expect(box(0).dataset.selected).toBeUndefined()
    expect(box(1).dataset.selected).toBe('true')
  })

  it('leaves a text with no id alone: the document has not adopted it yet', () => {
    renderEn(<TextLayer texts={[text('words')]} selectedId={undefined} onSelect={() => {}} onMove={() => {}} />)
    expect(box().tagName).toBe('DIV')
    expect(box().dataset.selected).toBeUndefined()
  })

  it('moves a text by the hand’s travel in map pixels, and carries it meanwhile', () => {
    const moved: [string, { x: number; y: number }][] = []
    const picked: string[] = []
    renderEn(
      <TextLayer
        texts={[text('words', {}, 'a')]}
        scale={0.5}
        onSelect={(id) => picked.push(id)}
        onMove={(id, by) => moved.push([id, by])}
      />,
    )
    fireEvent.pointerDown(box(), { clientX: 10, clientY: 10, pointerId: 1 })
    fireEvent.pointerMove(box(), { clientX: 50, clientY: 30, pointerId: 1, buttons: 1 })
    expect(box().style.left).toBe('180px')
    expect(box().style.top).toBe('240px')
    fireEvent.pointerUp(box(), { clientX: 50, clientY: 30, pointerId: 1 })
    // The browser's own click after a drag: the text moved, and must not be selected by it too.
    fireEvent.click(box())
    expect(moved).toEqual([['a', { x: 80, y: 40 }]])
    expect(picked).toEqual([])
    expect(box().style.left).toBe('100px')
  })

  it('keeps a press to itself, under Erase as under Select', () => {
    // The eraser gives no way to move a text. A press left to the map would start a pan that takes
    // the pointer, and the click would never reach the text.
    const presses: string[] = []
    renderEn(
      <div onPointerDown={() => presses.push('map')}>
        <TextLayer texts={[text('words', {}, 'a')]} onSelect={() => {}} />
      </div>,
    )
    fireEvent.pointerDown(box(), { clientX: 10, clientY: 10, pointerId: 1 })
    expect(presses).toEqual([])
  })
})
```

- [ ] **Step 3: Run it and watch it fail.**
  `npx vitest run --project app src/components/map/TextLayer.test.tsx --reporter=verbose`.
  Expected: FAIL, `./TextLayer` cannot be resolved.

- [ ] **Step 4: Write `src/components/map/TextLayer.tsx`.**

```tsx
// ABOUTME: MDT's text objects, drawn on the map as the styled labels they are in game.
// ABOUTME: HTML inside the map's canvas: the text zooms with the map, and CSS does MDT's layout.

import '@fontsource/archivo-narrow/700.css'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { MAP_SCALE, type Point } from '../../lib/geometry'
import { isBlankText, type MdtText } from '../../lib/mdt/objects'
import { parseTextRuns } from '../../lib/mdt/textRuns'
import { useObjectDrag } from './useObjectDrag'

/** How much of the box's width lies before the point it hangs by. */
const SHARE = { left: 0, center: 0.5, right: 1 } as const

/** The outline the game draws around each letter, and the shadow MDT adds (`:175`, `:1602`). */
const OUTLINE = 0.5 * MAP_SCALE
const TEXT_SHADOW = [
  ...Array.from({ length: 8 }, (_, i) => {
    const angle = (i * Math.PI) / 4
    return `${(Math.cos(angle) * OUTLINE).toFixed(2)}px ${(Math.sin(angle) * OUTLINE).toFixed(2)}px 0 #000`
  }),
  `${MAP_SCALE.toFixed(2)}px ${MAP_SCALE.toFixed(2)}px 0 #000`,
].join(', ')

/** What every text shares. The font is the one MDT ships; the others stand in while it loads. */
const FONT: CSSProperties = {
  fontFamily: "'Archivo Narrow', 'Arial Narrow', ui-sans-serif, system-ui, sans-serif",
  fontWeight: 700,
  lineHeight: 1,
  whiteSpace: 'pre',
  textShadow: TEXT_SHADOW,
}

/**
 * One text's box, as `layoutTextFrame` lays it out (`Modules/PresetText.lua:1708-1748`).
 *
 * `at` is the top of the upright text on its aligned side. The padding lies outside that point, so
 * the box is pulled back by it, and then by the share of its own width the alignment asks for:
 * percentages of a translation are the box's own size, which spares measuring it. It then turns
 * around its centre, CSS's default origin. MDT's angles go counter-clockwise and CSS's clockwise.
 */
function boxOf({ at, style }: MdtText, by: Point | null, blank: boolean): CSSProperties {
  const padding = (style.background ? 3 : 2) * MAP_SCALE
  const share = SHARE[style.align]
  return {
    ...FONT,
    left: at.x + (by?.x ?? 0),
    top: at.y + (by?.y ?? 0),
    padding,
    fontSize: style.size * MAP_SCALE,
    color: `#${style.color}`,
    textAlign: style.align,
    ...(style.background ? { background: 'rgba(0, 0, 0, 0.6)' } : {}),
    transform:
      `translate(calc(${-share * 100}% + ${(2 * share - 1) * padding}px), ${-padding}px) ` +
      `rotate(${-style.rotation}deg)`,
    // Nothing in it gives an emptied text a size, and its frame has to show.
    ...(blank ? { minWidth: '1em', minHeight: '1em', boxSizing: 'content-box' } : {}),
  }
}

/** The frame of the selected text: MDT's, a one-unit gold line inside the box (`:1591-1600`). */
const SELECTED: CSSProperties = {
  outline: `${MAP_SCALE}px solid var(--color-gold-400)`,
  outlineOffset: -MAP_SCALE,
}

/**
 * A route's text objects.
 *
 * The layer sits inside the transformed canvas, where `NoteLayer` sits over it: a pin keeps its
 * size on screen, a text is part of the map and zooms with it, as in MDT. It comes after the map's
 * SVG, so over the mobs, where MDT draws its texts too.
 *
 * A text lets the pointer through unless a tool can act on it: the mob under it still answers, and
 * there is nothing to open, since the words are already there to read. `onSelect` is that tool,
 * Select or Erase, and `onMove` comes with Select alone. Both need the text to carry an id, which a
 * preset's objects get once the document adopts them.
 */
export default function TextLayer({
  texts,
  scale = 1,
  selectedId,
  onSelect,
  onMove,
}: {
  texts: MdtText[]
  /** The map's zoom, which turns the hand's travel into map pixels while a text is dragged. */
  scale?: number
  /** The object the page is editing, so the matching text can mark itself. */
  selectedId?: string | null
  /** Clicking a text. Supplied only while a tool can act on one. */
  onSelect?: (id: string) => void
  /** Dragging a text, by how far in map pixels. Fires once, on release. */
  onMove?: (id: string, by: Point) => void
}) {
  const drag = useObjectDrag(scale, onMove)
  return (
    <div className="pointer-events-none absolute inset-0">
      {texts.map((text, index) => {
        const { id } = text
        // `undefined === undefined` would mark a text the document has not adopted yet.
        const selected = id != null && id === selectedId
        const blank = isBlankText(text)
        // An emptied text is a deleted one, but the reader may still be typing in its editor.
        if (blank && !selected) return null
        const by = id != null && drag.dragging?.id === id ? drag.dragging.by : null
        const shared = {
          'data-testid': `map-text-${index}`,
          'data-selected': selected ? 'true' : undefined,
          style: { ...boxOf(text, by, blank), ...(selected ? SELECTED : {}) },
        }
        const runs = parseTextRuns(text.text).map((run, i) => (
          <span key={i} style={run.color ? { color: `#${run.color}` } : undefined}>
            {run.text}
          </span>
        ))
        if (!onSelect || id == null) {
          return (
            <div key={`text-${index}`} {...shared} className="absolute">
              {runs}
            </div>
          )
        }
        return (
          <button
            key={`text-${index}`}
            {...shared}
            type="button"
            className="pointer-events-auto absolute cursor-pointer"
            onPointerDown={(e: ReactPointerEvent) => {
              drag.press(id, e)
              // Under Erase too, where nothing drags: left to the map, the press would start a pan
              // that takes the pointer, and the click would never reach the text.
              e.stopPropagation()
            }}
            onPointerMove={(e) => drag.move(id, e)}
            onPointerUp={(e) => drag.release(id, e)}
            onPointerCancel={(e) => drag.cancel(id, e)}
            onClick={() => {
              if (!drag.swallowClick()) onSelect(id)
            }}
          >
            {runs}
          </button>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 5: Run it and watch it pass.** If jsdom rewrites the `transform` or the `padding`
  string, change the assertion's pattern to what it keeps, never the component.

- [ ] **Step 6: Write the failing map tests** in `DungeonMap.test.tsx`, inside `describe('Preset
  notes')`.

```tsx
  const label = {
    ...note,
    text: 'pull this pack',
    id: 'a:1',
    style: { color: 'ff3030', size: 16, align: 'center' as const, background: true, rotation: 0 },
  }

  it('writes a text object on the map, and gives a pin to the plain note only', () => {
    const { container } = mount({ objects: [label, note] })
    expect(screen.getAllByTestId(/^note-pin-/)).toHaveLength(1)
    const text = screen.getByTestId('map-text-0')
    expect(text.textContent).toBe('pull this pack')
    // In the canvas, whose transform zooms it with the map, and after the mobs it is drawn over.
    const canvas = container.querySelector('[data-map-canvas]')!
    expect(canvas.contains(text)).toBe(true)
    expect(canvas.querySelector('svg')!.compareDocumentPosition(text)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('moves a text under Select without panning the map', () => {
    const moved: [string, { x: number; y: number }][] = []
    mount({ objects: [label], onSelectObject: () => {}, onMoveObject: (id, by) => moved.push([id, by]) })
    const text = screen.getByTestId('map-text-0')
    const canvas = text.closest<HTMLElement>('[data-map-canvas]')!
    const before = canvas.style.transform
    const scale = Number(before.match(/scale\(([\d.]+)\)/)![1])
    fireEvent.pointerDown(text, { button: 0, pointerId: 3, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(text, { pointerId: 3, clientX: 160, clientY: 140, buttons: 1 })
    fireEvent.pointerUp(text, { pointerId: 3, clientX: 160, clientY: 140 })
    expect(moved).toEqual([['a:1', { x: 60 / scale, y: 40 / scale }]])
    expect(canvas.style.transform).toBe(before)
  })
```

  Run, expect FAIL: two pins and no `map-text-0`.

- [ ] **Step 7: Mount the layer in `DungeonMap.tsx`.** Import `TextLayer` and `isTextObject`. After
  the map's `</svg>`, inside the canvas:

```tsx
        {/* Over the mobs and their markers, as MDT draws its texts, and zoomed with them. */}
        {objects && (
          <TextLayer
            texts={objects.filter(isTextObject)}
            scale={transform.scale}
            selectedId={selectedObjectId}
            onSelect={onSelectObject}
            onMove={onMoveObject}
          />
        )}
```

  And `NoteLayer`'s filter becomes
  `objects.filter((o): o is MdtNote => o.kind === 'note' && !isTextObject(o))`.

  Run `DungeonMap.test.tsx` and `NoteLayer.test.tsx`. Expected: PASS.

- [ ] **Step 8: Write the failing editor test** in `ObjectEditor.test.tsx`.

```tsx
  it('edits a text object as MDT stores it, and keeps its style', () => {
    const style = { color: 'ff3030', size: 16, align: 'center' as const, background: true, rotation: 15 }
    const seen: MdtObject[] = []
    renderEn(
      <ObjectEditor
        object={{ ...note, text: '|cff1eff00kick|r', style }}
        onChange={(o) => seen.push(o)}
        onDelete={() => {}}
      />,
    )
    expect(screen.queryByLabelText('Note text')).toBeNull()
    const field = screen.getByLabelText('Text') as HTMLTextAreaElement
    expect(field.value).toBe('|cff1eff00kick|r')
    fireEvent.change(field, { target: { value: 'kick' } })
    expect(seen).toEqual([{ ...note, text: 'kick', style }])
  })
```

  Then add `'map.text': 'Text'` to `en.ts` and `'map.text': 'Texte'` to `fr.ts`, after
  `map.noteText`, and in `ObjectEditor`, `const textLabel = t(object.kind === 'note' &&
  object.style ? 'map.text' : 'map.noteText')`, used for the `<span>` and the `aria-label`. Update
  its first `ABOUTME` only if it stops being true.

- [ ] **Step 9: Credit the font in `NOTICE.md`,** before *Wowhead*.

```markdown
## Archivo Narrow — SIL Open Font License 1.1

The map's text objects are set in [Archivo Narrow](https://github.com/Omnibus-Type/ArchivoNarrow)
Bold, the font MDT ships. Copyright 2019 The Archivo Narrow Project Authors. It comes from the npm
package `@fontsource/archivo-narrow`, whose `LICENSE` carries the full text, and the published site
serves the font files itself.
```

- [ ] **Step 10: The whole suite, the types, the build, and commit.** `npm run typecheck`,
  `npm test -- --reporter=verbose`, `npm run build`. In `dist/assets`, check that the fonts are
  files of their own and not inlined in the CSS. Subject: `Draw MDT's text objects as styled text`.

---

### Task 3: Prove it in a real browser, and document it

**Files:** Modify `e2e/text-objects.spec.ts`, `README.md`, `.claude/skills/testing/SKILL.md`.

**Interfaces consumed:** `map-text-<index>` (Task 2); `encodeMdtString`, `decodeMdtString`;
`openSession`, `acceptInvitation`, `newParticipant` (`e2e/fixtures.ts`).

- [ ] **Step 1: Rewrite the spec's head and scenarios.** It keeps `EXPORT`, `TABLE`, `SLUG`,
  `importString` and `copiedMdt`. `NOTES` becomes two lists: `TEXTS`, the objects `isTextObject`
  accepts, and `PINS`, the other notes. `STYLED` is the index in `TEXTS` of the one with a
  background. The scenarios:

  1. **`MDT’s text objects lie on the map in their own style`.** Import. Two `map-text-*`, one
     `note-pin-*`. For each text, from its box, its `offsetWidth` and the canvas's rectangle:
     - the middle of the upright text is at `at.x + (0.5 - f) * textWidth`, and its top at `at.y`,
       with `textWidth = offsetWidth - 2 * padding`: MDT's own formula (`:1741-1742`), to within one
       screen pixel;
     - `getComputedStyle` gives the colour, the background, and `size * 1920 / 840` as font size.

     `document.fonts.check('700 16px "Archivo Narrow"')` is true, polled.
  2. **`a text zooms with the map`.** Click *Zoom in* three times. The box's width over the map's
     width is unchanged, to within 1 %.
  3. **`a rotated text turns around its centre`.** On a decoded copy, set `d[10] = 30` and
     `d[8] = 'RIGHT'` on the styled entry, and give it two lines. Import. The centre of its screen
     rectangle is where MDT's formula puts the upright text's centre, and the rectangle is
     `w cos + h sin` wide.
  4. **The drag test of #57,** on `map-text-<STYLED>`, grabbed at its centre.
  5. **`a text emptied in the editor is deleted, and Ctrl+Z brings it back`.** Draw a line to adopt
     the objects, pick *Select*, click the styled text, fill *Text* with nothing: its frame is still
     there. Pick *Erase*, which closes the editor: it is gone, and the copied string holds one text
     object. `Ctrl+Z`: it is back with its words.
  6. **`a guest sees the styled text`.** Import, open a session, join from a second browser: the
     same two texts, the styled one red. The host draws a line, which adopts the objects: the
     guest's texts keep their style.

- [ ] **Step 2: Watch them fail for the right reason.** Scenario 1 and 5 fail against a build
  without Task 2; check at least that by making `isTextObject` return `false`, running the spec, and
  restoring it. Then break the formula's sign in `boxOf` and watch 1 and 3 fail. Restore.

- [ ] **Step 3: Run the whole e2e suite,** output to a file: `npm run test:e2e > <file>`.

- [ ] **Step 4: README,** *Drawing on the map*, after the paragraph on the tools:

```markdown
A text made with MDT's own *Text* tool is drawn as in game: its colour, size, alignment, background
and rotation, and the parts coloured with `|cffRRGGBB…|r`. *Select* moves it and rewrites its words,
codes included, and it keeps its style back in MDT; the style itself is set there. A text left empty
is deleted, as in MDT. Icon tags such as `{skull}` show as they are written for now.
```

  And *Testing*'s end-to-end row and file list in `.claude/skills/testing/SKILL.md`: the new
  scenarios, in one sentence, replacing the one about #57's drag.

- [ ] **Step 5: Commit.** Subject: `Prove MDT's styled texts in a real browser, and document them`.

---

### Task 4: Against the game, then the pull request

- [ ] **Step 1: Damien's capture.** Import the same test string here, take the same view in the built
  app, and lay both side by side. Compare the outline's width, the line spacing, the padding and the
  anchor of each alignment and rotation. Fix what differs in `TextLayer`'s constants, with the
  measure in the commit's body.
- [ ] **Step 2: By hand in the browser pane:** hover and click a mob under a text with no tool;
  select, move, rewrite, empty and erase a text; zoom to the maximum and look at the letters.
- [ ] **Step 3: A fresh reviewer** reads the branch against the spec and `AGENTS.md`.
- [ ] **Step 4: Merge `origin/main` in** if it moved, and run every suite again.
- [ ] **Step 5: Push and open the pull request,** with `Closes #112` and the in-game check in its
  body. Do not merge it, and do not enable auto-merge.
