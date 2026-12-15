# A first pull racing another peer — design

**Goal:** on a route nobody has written yet, no pull is lost because two peers acted at the same
moment. An import or a reset wins over a first pull made meanwhile, two first pulls are both kept,
and a guest who edits before the room's route arrives does not replace it.

**Tracks:** Dudesons/keystone-codex#118. Found while fixing #102, whose design is
`2026-12-14-import-race-design.md`.

## What happens today

The document of an unwritten route holds nothing. Its list of pulls, `pulls`, is created by
whoever writes first: `withPulls` on a first edit, `importRoute`, `reset`, or `seed` for a route
opened from storage.

Two lists created at once compete for one key of a `Y.Map`. Y.js keeps the one of the higher client
id, which is drawn at random, and drops the other with everything in it. Through the real hook, with
`editAtOnce` in `useRouteDoc.test.tsx`:

| Race | Lost, depending on the client ids |
| --- | --- |
| An import against a first pull | every imported pull, under the imported name |
| A reset against a first pull | the reset: the pull is still there |
| Two first pulls | one of the two, always |
| A guest's first pull, made before the room's route reaches it | the host's whole route, on the host's screen and in its storage, or else the guest's pull |

The last one needs no second hand at work: the guest only has to click while the session connects.

Once a list exists on both peers, the race is gone. An edit made inside a list that an import or a
reset replaces is dropped with it, in both orders of client ids.

## Decisions

### 1. Every document starts from the same empty list

`openDoc` applies one constant Y.js update, `BLANK`, before anything else. It holds an empty `pulls`
and is built with client id 0. The item that holds the list therefore has the same Y.js id in every
browser, so peers who have never met already share it. Nobody creates the list any more: first edits
go inside it, and Y.js merges them.

An import, a reset and `seed` still set `pulls`. Their set follows the shared list, so it replaces it
in every order of client ids.

A guest joins with such a document, instead of one that holds nothing. Its early edit goes into the
shared list. The route of a host who imported, reset or reopened it replaces that list, edit
included. The route of a host who built it by hand since the page opened is in that same list, and
the two merge.

### 2. The list is empty

It could have held the one empty pull that a fresh route shows. Two first pulls would then have met
in pull 1 instead of becoming two pulls. It does not, for two reasons:

- **A pull's content may differ between browsers.** #104 gives each pull a random id. Two documents
  that hold different content under the same Y.js id never agree on it, and nothing reports it.
- **A pull's shape may differ between builds.** Measured with one build that gives pulls an id and
  one that does not: clones are lost and the two documents stay different.

An empty list says nothing about what a pull is.

### 3. `BLANK` does not change

Two builds can meet in one session, for as long as a page stays open across a deploy. If their
`BLANK` differed, their first edits would race again, or worse. A test holds the update's bytes and
has a document started from them meet the hook.

### Rejected

- **One list per `source`, as #102 does for `objects` and `markers`.** It keeps a first pull out of
  an imported route. But two first pulls have the same `source`, none, so they still compete, and so
  do a guest's early edit and a route built by hand. Three of the new tests still failed with it.
- **Writing the list when the page opens.** Each browser would create its own, so every meeting would
  be a race, where today only unwritten routes are.
- **Blocking a guest's edits until the room answers.** It covers that case alone, and a relay that
  never answers would leave a guest with a frozen page.

## What stays as it is

- **Two first pulls at once give two pulls**, each with its pack. They can be merged from the menu.
- **Two first object edits, or two first marker edits, at once, on one `source`.** One is lost, as
  the earlier designs record.
- **A guest's object or marker drawn before the room's route arrives** is not shown once it has, when
  that route has a `source` (#102).
- **Mixed builds.** A peer still on the previous build has no shared list. First edits made at once
  with it race as they do today, until it reloads. Once the two have met, they edit together
  normally.
- **Nothing stored changes.** The document is never stored: `openDoc` rebuilds it from the MDT
  string.
- **Undo.** Pull actions are not undoable, and the list is in place before the undo manager exists.

## Testing

- **`src/lib/mdt/useRouteDoc.test.tsx`**, each race in both orders of client ids where the order
  matters:
  - an import, and a reset, against a first pull; the same against an edit of a written route, which
    already held;
  - two first pulls at once;
  - a guest who edits before the room's route reaches it, the route being imported, then built by
    hand. The host's stored string is checked too, since that is what was overwritten;
  - a document started from the bytes of `BLANK`, as another build would start it, against the hook's
    own first pull.
- **`e2e/pulls.spec.ts`**: two browsers on an unwritten route, held apart with `gateRelay`, each add
  a first pack. Both show both. This is the race that fails every time without the fix: client ids
  are random in a browser, so an import against a first pull fails only half the time. A guest adding
  a pack while its messages are held would be no different from this one.

## Files

| File | Change |
| --- | --- |
| `src/lib/mdt/useRouteDoc.ts` | `BLANK`; `openDoc` starts from it, and a guest joins with `openDoc(null)`; `withPulls` no longer creates the list; the comments on them |
| `src/lib/mdt/useRouteDoc.test.tsx` | the races above |
| `e2e/pulls.spec.ts` | the scenario |
| `.claude/skills/testing/SKILL.md` | the new scenario |
