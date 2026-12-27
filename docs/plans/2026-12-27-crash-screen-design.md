# A screen for a component that throws — design

Issue: [#142](https://github.com/Dudesons/keystone-codex/issues/142).

## The problem

A component that throws while rendering leaves the reader on a blank page. `LoadBoundary` is the
app's only error boundary, and it stops one error on purpose: a `CodexLoadError`. It throws
anything else again (`src/components/LoadBoundary.tsx:37`), nothing stands above it
(`src/App.tsx:21`, `src/main.tsx:14-24`), and React unmounts a tree whose error no boundary keeps.

The page that fails to *load* has its screen and its tests. This is about every other error
thrown in render.

## Decisions

Taken with the maintainer on 2026-12-27.

1. **A second boundary, above `LoadBoundary`.** `LoadBoundary` keeps its single case and is not
   edited: its header says any other error "goes on up as it is", and now something is up there.
2. **One sentence about the route, on a route page only.** It describes how a route is kept and
   promises nothing — see *What the screen cannot promise*.
3. **The error's own words are shown**, small, under the button. The app has no error-reporting
   service; without them a player can only say "it crashed".
4. **A new address clears the screen**, as it clears a load failure.
5. **A link to the home page stands beside the reload.** A page that throws on every load would
   otherwise hold its reader: the screen takes the place of the whole app, header included.

## What the screen cannot promise

The issue says "nothing is lost". That is not always true, so the screen does not say it.

- A reader's own route is saved to the browser on every change
  (`src/lib/mdt/useRouteDoc.ts:848-867`), but a save that fails — a full quota, private browsing —
  is swallowed on purpose (`:855-857`), so that it never interrupts editing.
- A guest saves nothing (`:849`). The room's route lives in the documents of those still in the
  session; the relay stores nothing. A guest alone in a room has the only copy.
- From above the page, the boundary knows the address and nothing else. It can tell a route page
  from another, and cannot tell a host from a guest.
- A reload does not bring everyone back to their session. It offers the room only when the address
  carries `?room=`, which a session link puts there; a host, and a guest who typed the code, join
  without it. So the sentence says to reload, *then* to join again.

So the sentence states the mechanism, the same for everyone on a route page: a route of yours is
saved in this browser as you edit it; a session's route stays with those still in it.

## What the reader sees

In place of the app, centred as the load failure is, inside `role="alert"`:

1. That something broke while showing the page, and that it is a bug in the codex.
2. On a route page (`/d/<slug>/route` and `/d/<slug>/route/briefing`) only, the sentence about the
   route.
3. The *Reload* button — the existing `ReloadButton`.
4. A link to the home page, under the existing key `dungeon.backHome`.
5. Small, a line asking the reader to pass on what follows if it happens again, then the error's
   name and message. A thrown value that is not an `Error` is shown as its string.

Strings, in the register of the dictionaries around them — the French one says *tu*:

| Key | English | French |
| --- | --- | --- |
| `crash.failed` | Something broke while showing this page. That is a bug in the codex. | Quelque chose a cassé pendant l’affichage de cette page. C’est un bug du codex. |
| `crash.route` | A route of yours is saved in this browser as you edit it. A session’s route stays with those still in it: reload, then join them again. | Une route à toi est enregistrée dans ce navigateur au fil de tes modifications. Celle d’une session reste chez ceux qui y sont encore : recharge, puis rejoins-les. |
| `crash.detail` | If it happens again, pass this on: | Si cela se reproduit, transmets ceci : |

## How it is built

- **`src/components/CrashBoundary.tsx`**, a class component on the model of `LoadBoundary`:
  `getDerivedStateFromError` keeps the error, `componentDidUpdate` drops it when `resetKey`
  changes, and `render` shows the screen for any error it holds. Props: `resetKey`, `onRoutePage`,
  `onReload` (a test's recorder, as on `LoadBoundary`) and `children`.
- **`src/App.tsx`** wraps `LoadBoundary` in it, hands it the same `pathname` as `resetKey`, and
  tells it whether that path is a route page. The boundary sits inside the locale provider and the
  router, which the screen needs for its words and its link.
- **A `CodexLoadError` never reaches it**: `LoadBoundary`, below, shows its own screen for that
  one and throws the rest.

### A bug stays loud

The boundary swallows nothing. React logs every error a boundary catches; under jsdom the tests
of `LoadBoundary` already assert that line through a helper, `reporting`, which moves to
`src/test/` so that both test files share it.

Whether React logs it in the production build too is not known here. The end-to-end scenario
measures it: it asserts that the error reaches the browser's console. If the console stays
silent, the boundary logs the error itself in `componentDidCatch`.

## Testing

- **`CrashBoundary.test.tsx`** (jsdom): the screen and its button, in English and in French; the
  reload recorder called once; the route sentence present on a route page and absent elsewhere;
  the error's name and message shown, and a thrown string shown as it is; the link to the home
  page; the screen cleared by a new `resetKey`. Every test asserts the line React logs, so the
  output stays pristine.
- **The two boundaries together**: a `CodexLoadError` thrown under both shows the load failure's
  message and not the crash screen. `LoadBoundary.test.tsx` keeps its tests as they are.
- **`App.test.tsx`**: the route table renders as before under the added boundary.
- **End to end, `e2e/crash.spec.ts`**: the browser is served a dungeon chunk the running code does
  not understand — what a deploy out of step with an open tab can do — through `page.route`, as
  `e2e/loading.spec.ts` serves a missing one. The scenario expects the screen, the error's words
  and the error in the console; then it restores the chunk, reloads, and finds the page.

**The trigger was measured before the plan was written.** `loadBase` wraps the import itself in
`asLoadError` (`src/lib/codex.ts:60`), so a chunk that fails to *import* is a load failure; a
chunk that imports and holds the wrong shape fails later, in `registerBundle`, as a plain error.
A throwaway probe served `export default {}` for a dungeon's base chunk to Chromium on the
production build: the Overview, the codex, the route and its briefing each went blank, with no
alert and an uncaught `TypeError`, and came back on a reload once the chunk was restored. No
production code has to change for the scenario to throw, and nothing in it is a mock: the browser,
the build and the error are real, and only one answer of the network is wrong.

## Documentation

- `README.md` says nothing of the load failure's screen today, and gains nothing here.
- `.claude/skills/testing/SKILL.md` lists the new suites.

## Out of scope

- **Errors outside render.** A boundary catches what is thrown while rendering and in lifecycle
  methods. An error in a click handler or a promise does not blank the page, and is not caught.
- **The providers above `App`** — the locale, the pick of tags, the router. If one of them throws,
  the page is still blank.
- **A link to report the bug on GitHub.** It needs the repository's address, which
  [#140](https://github.com/Dudesons/keystone-codex/issues/140) has to decide.
- **An error-reporting service**, which the issue excludes.

## Known costs

- The screen replaces the whole app, header and footer included.
- The route sentence shows on a route page whatever the route holds, an empty one included.
- The error's words are a developer's, in English, in both languages.
