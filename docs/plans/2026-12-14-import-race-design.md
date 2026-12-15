# An import racing a peer's first edit — design

**Goal:** after a route import, every peer shows and exports the imported preset's objects and
markers, even when another peer's first edit was still in flight. Nothing drawn on the new route is
lost to that edit. The same holds after a reset.

**Tracks:** Dudesons/keystone-codex#102.

## What happens today

`objects` and `markers` are absent from the document until the first edit, and derived from `source`
until then. `withAdopted` (`src/lib/mdt/useRouteDoc.ts`) creates the key on that first edit.
`importRoute` sets `source` and deletes both keys.

A `Y.Map` delete removes only the value the deleting peer has seen. When peer A's first edit and peer
B's import are concurrent, B deletes a key it knows as absent, which deletes nothing. A's container
survives under B's `source`: the old preset's content, plus A's edit, on the new route.

Reproduced three ways:

- **In bare Y.js**, in the issue.
- **Through the real hook**, with `editAtOnce` in `useRouteDoc.test.tsx`. Objects keep the ids that
  adoption gave them. Markers read `{ '1:1': 4, '1:3': 7 }`, where the new preset has `{ '1:2': 2 }`.
- **In two Chromium browsers over the real relay**, on Murder Row. The host had imported
  `real-export-markers.txt` (8 markers) and set its first marker while the guest imported
  `real-export-strokes.txt` (no marker, 11 objects). Both browsers ended with 9 markers over the
  guest's 11 objects.

## Decisions

### 1. An adopted container lives under a key that names its `source`

`objects` and `markers` become families of keys: `objects@<tag>` and `markers@<tag>`, where the tag
names the `source` the container was read from. The objects' key is `drawings@<tag>` since #120, which
changed what a stored object holds (amended on 2026-12-15: `2026-12-15-undo-removal-design.md`).

The tag is `${client}:${clock}`, the Y.js id of the item that holds `source`, or `''` when the
document holds no `source`: a route never imported, reset or reopened from storage. Every
`root.set('source', …)` creates an item, so every import changes the tag, even an import of the same
string, and the tag is the same on every peer. Nothing that writes `source` has to maintain it.

`reset` sets `source` to `''` instead of deleting it, so a reset changes the tag too. `decodeSource`
already reads an empty string as no preset. Deleting `source` would leave the tag at `''` before and
after a reset on a route that had none, and the two containers would compete again.

Reading it takes `root._map` and `Item.id`, which Y.js's typings declare but its documentation does
not cover. `undoMayDelete` already reads `_map`.

Rejected:

- **One key, with the tag in a sibling key.** This was the first choice, and was built. It keeps an
  old container out of the new route, but the two containers still compete for one key. When B
  imports and edits before hearing of A's first edit, Y.js keeps the container of the higher client
  id. If that is A's, its tag makes it ignored, and everything B did on the new route is gone on both
  peers. Measured through the real hook: lost in one order of client ids, kept in the other. A paused
  session stretches that window to minutes.
- **The source string as the tag.** It needs no internals, but a concurrent re-import of the same
  preset would keep the old edit.
- **Adopting at import.** No first edit would create the key, so the race would go. It breaks the
  promise that a session which never edits leaves the document untouched (decision 1 of
  `2026-08-18-mdt-object-editing-design.md`).

### 2. Only the current `source`'s container is ever read

One helper, `adopted(root, key)`, returns the container under the current `source`'s key, or
`undefined`. Everything that asks whether a key is adopted goes through it:

- `readRouteObjects` and `readMarkers`, hence `readRoute`, `currentObjects` and `currentMarkers`;
- `withAdopted`, before it edits. After the race, the next edit therefore adopts the new preset.

A key adopted later inherits all of this by going through `withAdopted` and `adopted`.

`undoMayDelete` recognises a stored object by the key that holds its array. It now accepts any key of
the `objects` family.

### 3. Import and reset still delete

`importRoute` and `reset` delete every key of both families that they can see. This is cleanup: the
new `source` already hides the old containers.

A container that escapes the deletion stays in the document, unread, until the next import or reset
removes it.

### 4. Undo does not change

Adoption keeps its transaction with no origin, so it stays outside undo (#97), and so does the
adoption that follows a race.

## What stays as it is

- **Two first edits at once, on one `source`.** One is lost, as both earlier designs record.
- **A level picked while a peer imports** survives the import. `difficulty` is not adopted, and its
  race is documented on `Adopted`.
- **A peer's import does not clear my undo stack.** Undoing an edit made on the replaced route changes
  nothing on screen. That is already so when the import arrives after the edit.
- **Mixed builds.** A peer still on the previous build and an updated one do not see each other's
  object and marker edits until the first reloads. This lasts as long as a session open across a
  deploy. The document itself is never stored (`openDoc` rebuilds it from the MDT string), so nothing
  needs migrating.
- **A guest that edits before its first sync with the room.** It joins with an empty document, so
  its container is read from no `source`: once the room's `source` arrives, the edit is not shown.
  Before this change it could replace everyone's objects or markers.

## Testing

- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`**, through `editAtOnce`:
  - After the race, both peers show and export the new preset's objects. The same for its markers,
    an import of the same string again included.
  - What the importer marked on the new route before the merge survives it, in both orders of client
    ids. So does what a peer marked since resetting a route that was never imported, and the racing
    edit does not.
  - The edit that follows the race applies to the new preset's content and reaches both peers, for
    each key. Undoing it takes back that edit alone.
  - A reset racing a first edit on an imported route leaves no object and no marker.
  - The sequential re-import tests and #97's undo tests pass unchanged. The concurrent undo tests
    cover `undoMayDelete` under the new keys.
  - The tag's clock: a host that imports twice, racing its second import, still drops the edit.
  - The cleanup: a bare document in the room holds no `objects@…` nor `markers@…` key after an
    import or a reset.
- **End-to-end, `e2e/markers.spec.ts`**: the Murder Row scenario above.
  - Both browsers show the new preset's drawings and no marker, and so does a third that imports the
    copied string.
  - A helper holds each page's outgoing socket messages (Playwright's `routeWebSocket`, connected to
    the real relay) and releases them once both have edited. The relay and the messages are real, and
    only their delivery is late, so this is no mock. Damien agreed to it on 2026-12-15.
  - The guest shows no marker before the merge either. The scenario therefore waits for a later change
    of the host's to reach the guest before it checks, or it would pass without testing anything.
  - Each gate lets through at least one message, and the importer still shows the earlier markers
    when it pastes: the delay happened.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | `sourceTag`, `adoptedKey`, `adopted`, `forgetAdopted`, and their use in the reads, `withAdopted`, `undoMayDelete`, `importRoute` and `reset`; the comments on them |
| `src/lib/mdt/useRouteDoc.test.tsx` | the race, the importer's own edits, the edit after it, the racing reset |
| `e2e/markers.spec.ts`, `e2e/fixtures.ts` | the scenario, and the helper that holds messages |
| `.claude/skills/testing/SKILL.md` | the new scenario |
| `docs/plans/2026-12-14-raid-markers-design.md`, `docs/plans/2026-08-18-mdt-object-editing-design.md` | amendments naming #102 |
