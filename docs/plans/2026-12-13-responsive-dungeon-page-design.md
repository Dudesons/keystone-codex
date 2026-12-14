# A dungeon page that fits tablets and phones — design

**Goal:** the codex and route pages keep a usable map at every width. Below the width where a side
panel fits beside the map, the panel folds into a drawer over the map, and a switch above the map
says which of them is in front. On a phone the drawer covers the whole screen, which makes it a tab.

**Tracks:** Dudesons/keystone-codex#59.

## Measured

At 307934b, dev build, Den of Nalorakk, Chromium viewport emulation in the desktop app's browser
(2026-12-13). Width of the box carrying `[data-map-viewport]`, and of the dungeon's `<h1>`:

| Viewport | Codex page map | Route page map | `<h1>` |
| --- | ---: | ---: | ---: |
| 375 × 812, phone emulation | **0** (page lays out 414 wide) | **0** (page lays out 760 wide) | **0** |
| 768 × 1024 | 368 | **8** | 118 |
| 1024 × 768 | 624 | **264** | 118 |
| 1440 × 900 | 1040 | 680 | 118 |

Since #77 the map at 1024 × 768 is 707 px tall, where the issue measured 176; the width is the
issue's. Two causes, both in `src/routes/DungeonPage.tsx` and `src/components/DungeonHeader.tsx`:

- **The side panels never shrink.** `w-[360px] shrink-0` on the route page's left column and
  `w-[400px] shrink-0` on the right panel leave the map whatever is left of the width after them.
- **The header never wraps.** Its right-hand group (search, the three page tabs, the language
  switch) keeps its width, so on a phone the title block shrinks to nothing and the page overflows.
  This is the only defect of the briefing page on a phone: its content below the header reads well.

One constraint the layout must respect: **the join invitation lives inside the route panel.**
`ArrivalDialog` is rendered by `RoutePanel` and positioned `fixed`. A panel hidden with
`display: none` hides the dialog with it, and a panel moved with `transform` would become the
dialog's containing block instead of the viewport. `e2e/session.spec.ts` asserts the invitation
lands in the viewport, because it once needed scrolling to reach.

## Design

### Each panel docks from its own width

A panel sits beside the map, as today, once the screen leaves the map enough room beside it:

| Panel | Docked from | Map left beside it at that width |
| --- | --- | --- |
| The right panel — `CodexPanel` or `RoutePanel` | 1024 px (Tailwind's `lg`) | 624 px |
| The route page's left column — tools, then the mob card or the object editor | 1280 px (`xl`) | 520 px, with both docked |

**Nothing changes at 1280 px and above.** That is also the width of Playwright's "Desktop Chrome"
device, which every existing end-to-end scenario runs at.

A single width for both panels was rejected: a desktop window between 1024 and 1279 px would lose
the docked codex it has today.

### Below that width, a drawer over the map

An undocked panel is laid over the map, on its own side, at its own docked width: 360 px on the
left, 400 px on the right. Under 640 px (`sm`) it takes the whole width, so on a phone it covers
the map entirely and behaves as a tab. One mechanism serves both sizes.

- **The map is always laid out underneath, at its real size.** Its fit and its zoom stay right, and
  opening or closing a drawer does not refit it.
- **A closed drawer stays mounted**, with the `hidden` attribute. Whatever it holds — a scroll
  position, a half-typed import, a focused card — survives switching to the map and back.
- **No `transform` on a drawer**, and nothing else that makes it a containing block for fixed
  descendants (`filter`, `backdrop-filter`): the invitation must stay positioned on the viewport.
- A drawer carries `z-10`, so it paints over the map's own overlays, which carry no z-index.

Stacking the panels under the map on a phone was rejected: the map captures touch drags
(`touch-action: none`), so scrolling the page past it would be a fight, and its height would be
arbitrary.

### A switch says what is in front

A bar between the header and the map offers the map and every panel that is not docked:

| Page | Under 1024 px | 1024–1279 px | 1280 px and above |
| --- | --- | --- | --- |
| Codex | Map · Codex | — | — |
| Route | Mob & tools · Map · Route | Mob & tools · Map | — |

The bar is absent when every panel is docked. Its buttons carry `aria-pressed` inside a `group`
labelled "Show"; they are not a `tablist`, because on a wide screen the panels are not tabs.
"Codex" and "Route" reuse the `tab.codex` and `tab.route` keys. The new keys, in both
dictionaries:

| Key | English | French |
| --- | --- | --- |
| `view.label` | Show | Afficher |
| `view.map` | Map | Carte |
| `view.tools` | Mob & tools | Fiche & outils |

**Docking is decided in JavaScript, with `matchMedia`, not with `lg:` and `xl:` classes.** The
switch has to know which panels are docked to offer the right buttons and to press the right one:
on the route page between 1024 and 1279 px, the docked route panel being "in front" means the map
is, and only the page can know that. One module holds both widths, and the layout and the switch
read them from there, so CSS and script cannot disagree.

The page holds one piece of state: which view is in front, `'tools' | 'map' | 'panel'`. A choice
naming a docked panel shows as the map.

### What comes to the front on its own

Five rules, and the arrival by tab that goes with the first. No other. Each one exists because,
without it, something would happen behind a drawer where a phone reader cannot see it.

1. **On arrival, the right panel is in front** — reading comes first on a phone: the codex, or the
   route panel. An address carrying `?focus=` opens on the map instead, since it asks for a place
   on it.
   - **A tab is an arrival too.** Choosing the Codex or the Route tab puts the right panel in
     front, since the page is not remounted between them and the map chosen on the other tab would
     otherwise follow the reader across. A `?focus=` or an invitation arriving with the tab still
     wins.
2. **A new `?focus=` brings the map to the front.** A pull chip in a card jumps the map; without
   this rule the jump happens behind the codex.
3. **Clicking a mob on the map, on the codex page, brings the codex to the front**, at that mob's
   entry. Without it a tap on a phone changes a list nobody can see.
4. **A new invitation or a new shared route brings the route panel to the front**, when `?room=`
   or `?route=` takes a new value. This is what keeps `ArrivalDialog` displayed.
5. **On the route page, placing a note or freezing a mob with a right-click or a long press brings
   the left column to the front.** Both put their result there, the note's editor and the mob's
   card, and without this rule a phone reader sees an empty pin or nothing at all. Selecting an
   existing note does not: that press can begin a drag, and covering the map would break it.

Rules 2 to 4 react to a *change* of value, so a reader who then picks another view keeps it: a
room stays in the address for the whole session, and must not pin the route panel in front.

Rule 4 adjusts state while rendering, not in an effect. `ArrivalDialog` places focus once, when the
offer appears; with an effect the dialog would mount inside a hidden panel first, its `focus()`
would land nowhere, and nothing would place it again once the panel showed.

Moving `ArrivalDialog` into a portal was rejected. It would work, but three of its tests query
through `container`; two assert the dialog is absent, and would pass vacuously once it rendered
into `document.body`.

### The header wraps

The header gets `flex-wrap`: on a narrow screen its right-hand group drops under the title rather
than crushing it. This fixes the briefing page as well.

## Out of scope

- **Touch gestures on the map.** Panning with one finger works through pointer events; there is no
  pinch to zoom, only the wheel and the zoom buttons.
- **What only a mouse can do.** The route page's left column follows the hovered mob, which a
  touch screen cannot do; a long press still freezes it, as a right-click does.
- **The home and tips pages.** The home page lays out within 375 px today; the tips page was not
  measured.

## Testing

- **Unit (`app` project).** The module holding the two widths: which panels are docked at 375,
  768, 1024 and 1280 px, and that a change of width is reported.
- **Integration (`DungeonPage.test.tsx`, jsdom).** jsdom has no `matchMedia`; a test sets the
  width it lays out at through a helper in `src/test/`, the same kind of environment stub as the
  `ResizeObserver` the file already installs. At 1280 px: no switch, every panel shown. At
  1024 px: the route panel docked, the left column a drawer. At 375 px: the buttons each page
  offers and which one is pressed, the five rules above, the invitation's focus placed when it
  arrives while the map is in front, and a drawer keeping its state across a switch.
- **End-to-end (`e2e/layout.spec.ts`, new).** At 375 × 812 with touch, 768 × 1024, 1024 × 768 and
  1280 × 720, on the briefing, codex and route pages: the map's width, a title wider than zero, no
  horizontal overflow. On a phone, the codex → map → tap a mob → codex-at-its-entry journey. The
  invitation-in-the-viewport check in `e2e/session.spec.ts` gains a phone variant.
- **`.claude/skills/testing/SKILL.md`** names the new scenarios and the `matchMedia` stub.
- **The pull request** carries screenshots at phone, tablet and desktop sizes.
