# An import racing a peer's first edit — design

**Goal:** after a route import, every peer shows and exports the imported preset's objects and
markers, even when another peer's first edit was still in flight.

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

### 1. An adopted container records which `source` it was read from

Each adopted key gets a sibling key, `objectsSource` or `markersSource`: the **tag** of the `source`
the container was adopted from. `withAdopted` writes both in the same transaction.

The tag is `${client}:${clock}`, the Y.js id of the item that holds `source`, or `''` when the route
has no source. Every `root.set('source', …)` creates an item, so every import changes the tag, even an
import of the same string, and the tag is the same on every peer. Nothing that writes `source` has to
maintain it.

Reading it takes `root._map` and `Item.id`, which Y.js's typings declare but its documentation does
not cover. `undoMayDelete` already reads `_map`.

The two keys cannot come from different peers. Every transaction that writes one writes the other, so
Y.js settles both conflicts the same way.

Rejected:

- **The source string as the tag.** It needs no internals, but copies the preset into the document
  once per adopted key, and a concurrent re-import of the same preset would keep the old edit.
- **The tag in the key's name** (`objects@<tag>`). A stale container is never read, but stays until
  the next import, and `undoMayDelete` and the deletions must match by prefix.
- **Adopting at import.** No first edit would create the key, so the race would go. It breaks the
  promise that a session which never edits leaves the document untouched (decision 1 of
  `2026-08-18-mdt-object-editing-design.md`).

### 2. A container adopted from another `source` is absent

One helper, `adopted(root, key)`, returns the container when its tag matches the current `source`, and
`undefined` otherwise. Everything that asks whether a key is adopted goes through it:

- `readRouteObjects` and `readMarkers`, hence `readRoute`, `currentObjects` and `currentMarkers`;
- `withAdopted`, before it edits.

The second matters as much as the first. If `withAdopted` still found the leftover, the next edit
would land inside a container nobody reads. Since it does not, that edit adopts the new preset and
sets the key over the leftover. Every peer has seen the leftover by then, so the set replaces it.

A key adopted later inherits all of this by going through `withAdopted` and `adopted`.

### 3. Import and reset still delete, as cleanup

`importRoute` and `reset` delete each adopted key with its tag. The tag is now what keeps an old
container out of a new route; the deletion returns the document to the shape of one never edited.

### 4. Undo does not change

Adoption keeps its transaction with no origin, so it stays outside undo (#97), and so does an adoption
over a leftover.

## What stays as it is

- **Two first edits at once.** One is lost, as both earlier designs record.
- **A reset racing the first edit of a route with no `source`.** The tag is `''` before and after, so
  that one edit survives the reset. Nothing else of the old route does: adoption had nothing to read.
- **A level picked while a peer imports** survives the import. `difficulty` is not adopted, and its
  race is documented on `Adopted`.
- **A peer's import does not clear my undo stack.** Undoing an edit made on the replaced route changes
  nothing on screen. That is already so when the import arrives after the edit.
- **Mixed builds.** A peer still on the previous build adopts without a tag, so updated peers do not
  see its edits until it reloads. This lasts as long as a session open across a deploy. The document
  itself is never stored (`openDoc` rebuilds it from the MDT string), so nothing needs migrating.

## Testing

- **Y.js, `src/lib/mdt/useRouteDoc.test.tsx`**, through `editAtOnce`:
  - After the race, both peers show and export the new preset's objects. The same for its markers.
  - The edit that follows the race applies to the new preset's content and reaches both peers, for
    each key. Undoing it takes back that edit alone.
  - A reset racing a first edit on an imported route leaves no object and no marker.
  - The sequential re-import tests and #97's undo tests pass unchanged.
- **End-to-end, `e2e/markers.spec.ts`**: the Murder Row scenario above.
  - Both browsers show the new preset's drawings and no marker, and so does a third that imports the
    copied string.
  - A helper holds each page's outgoing socket messages (Playwright's `routeWebSocket`, connected to
    the real relay) and releases them once both have edited. The relay and the messages are real, and
    only their delivery is late, so this is no mock. Damien agreed to it on 2026-12-15.
  - The guest shows no marker before the merge either. The scenario therefore waits for a later change
    of the host's to reach the guest before it checks, or it would pass without testing anything.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | `sourceTag`, `adopted`, the tag written by `withAdopted` and deleted by `importRoute` and `reset`; the comments on `Adopted`, `withAdopted` and `importRoute` |
| `src/lib/mdt/useRouteDoc.test.tsx` | the race, the edit after it, the racing reset |
| `e2e/markers.spec.ts`, `e2e/fixtures.ts` | the scenario, and the helper that holds messages |
| `.claude/skills/testing/SKILL.md` | the new scenario |
| `docs/plans/2026-12-14-raid-markers-design.md`, `docs/plans/2026-08-18-mdt-object-editing-design.md` | amendments naming #102 |
