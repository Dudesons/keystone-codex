# The map's legend on small screens — design

**Goal:** on a phone, the map arrives uncovered. The legend still opens from its button, and
nothing changes on a tablet, a laptop or a desktop.

**Tracks:** Dudesons/keystone-codex#85.

## Measured

On `main` at 5017f5a, dev build, Den of Nalorakk, Chromium viewport emulation in the desktop app's
browser (2026-12-14). The legend is 240 × 470 px at every size. The last column is the share of
the box carrying `[data-map-viewport]` that the legend's box overlaps:

| Window | Page | Map | Map covered by the legend |
| --- | --- | --- | --- |
| 375 × 812, phone | codex and route | 375 × 637 | **47 %** (64 % of its width, 74 % of its height) |
| 812 × 375, phone held sideways | codex | 812 × 277 | 28 %, but **96 % of its height** |
| 768 × 1024, tablet | route | 768 × 926 | 16 % |
| 1024 × 768 | codex | 624 × 707 | 26 % |
| 1280 × 720 | route | 520 × 659 | 33 % |
| 1280 × 720 | codex | 880 × 659 | 19 % |

`showLegend` starts `true` on every mount of `DungeonMap`. The legend lets the pointer through
(`pointer-events-none`), except on its five pip rows, so the map underneath still answers. On a
phone the reader just cannot see it.

The phone held sideways is wider (812 px) than the tablet (768 px), so width alone cannot single
it out. Its height is what sets it apart.

## Design

### Where the legend opens by itself

The legend opens by itself only when the window is **at least 640 px wide and 500 px tall**.
Elsewhere it starts closed, and the *Legend* button opens it.

- **640 px** is Tailwind's `sm`. Below that width, a folded side panel's drawer covers the whole
  screen (`DRAWER` in `src/routes/DungeonPage.tsx`), so the page already treats that width as a
  phone.
- **500 px**: in a window less tall than that, the map is shorter than the legend itself. The map
  gets the window's height minus the header, which is at least 61 px tall at every size measured
  above, and the legend is 470 px. Any phone held sideways falls below it. A tablet or a laptop window does not come close.

| Window | Legend on arrival |
| --- | --- |
| 375 × 812 | closed |
| 812 × 375 | closed |
| 768 × 1024 | open, as today |
| 1024 × 768 | open, as today |
| 1280 × 720 | open, as today |

### It follows the window until the reader presses the button

`DungeonMap` holds the reader's choice, `boolean | null`, which stays `null` until they press
*Legend*. What shows is that choice, or else whether the window has room:
`legendChoice ?? roomy`.

- **Until the reader presses the button, the legend follows the window**, like the side panels of
  #82. It opens and closes as a window is resized, or as a tablet turns, across 640 × 500.
- **Once the reader presses it, their choice holds** for as long as the map stays mounted. A resize
  never undoes something the reader asked for.
- **Nothing is stored.** This is the same choice as for `hiddenPips`: a view preference does
  not outlive the page. Remembering an open legend would also bring the problem back on every
  visit from a phone where the reader once opened it.

Deciding once, at mount, was rejected. Rotating a tablet or resizing a window would leave the
legend set for the size it was mounted at, while the side panels beside it follow the new size.

### Where the code goes

- **`src/lib/media.ts`, new.** `useMinWidth(px)` moves out of `src/lib/docking.ts`, and
  `useMinHeight(px)` sits beside it. Both read `matchMedia` through `useSyncExternalStore`, in one
  private hook that takes the query. `docking.ts` imports `useMinWidth` from there. The legend's rule does
  not belong in `docking.ts`, which decides which side panels dock.
- **`DungeonMap.tsx`.** `LEGEND_OPENS_FROM = { width: 640, height: 500 }`, the two hooks, and the
  reader's choice. The doc comments that say the legend is "open from the start" say where.
- **The *Legend* button gets `aria-pressed`**, as each button of `ViewSwitch` has. Its state used
  to be said only by its colour. Now that it depends on the window too, assistive technology needs
  to hear it.
- **`src/test/viewport.ts`** answers `(min-height: Npx)` as well as `(min-width: Npx)`.
  `layOutAt(width, height = 720)` sets the whole window. An existing call, which names a width
  only, lays out at 720 px tall: tall enough for the legend, and the height of Playwright's
  "Desktop Chrome".

### Consequences

- **The credit moves one tap away on a phone.** The legend carries the MDT and Blizzard credit on
  the codex and route tabs, which have no footer (`SiteFooter.tsx`). On a phone that credit now
  shows once the legend is opened. The briefing page keeps the full footer.
- **No other page changes.** The legend lives only in `DungeonMap`.

## Out of scope

- A smaller or scrollable legend. The legend's content does not change.
- Remembering the reader's choice across visits.

## Testing

- **Unit (`src/lib/media.test.tsx`, new).** `useMinHeight` at 499 and 500 px, and a change of
  height reported to a mounted component. `useMinWidth` stays covered through `useDocked` in
  `docking.test.tsx`, unchanged.
- **Integration (`DungeonMap.test.tsx`, jsdom).** The file installs the `matchMedia` stub. At
  1280 × 720 the legend is open, so every existing legend test keeps its meaning. It starts closed
  at 375 × 812 and at 812 × 375. At the limits, it is open at 640 × 500 and closed at 639 × 500 and
  at 640 × 499. The button says `aria-pressed`. The legend follows a resize while the reader has
  not pressed the button, and the reader's choice survives a resize in either direction.
- **End-to-end (`e2e/layout.spec.ts`).** Each size in `SIZES` states whether the legend is open on
  arrival, and the codex and route pages check it. At 375 × 812, with the map brought in front, the
  legend is absent and the *Legend* button still opens it. A phone held sideways, 812 × 375, gets
  its own test. The 1280 × 720 row guards that nothing changes on a laptop.
- **Docs.** The README's paragraph on narrow screens gains a sentence. The testing skill describes
  the stub's second query and names the new scenarios.
