# The map on a phone: its legend, two fingers, and zooming out — design

**Goal:** on a phone, the open legend leaves the map's buttons in sight and is easy to close, two
fingers zoom the map, and zooming out never zooms in.

Damien reported the first two from a phone on 2026-12-16. The third was found while measuring them.

## Measured

On `main` at 2178bce, dev build, Den of Nalorakk in French, Playwright's Chromium (2026-12-16).

**The legend covers the buttons.** It is 240 × 470 px at the map's top right, whatever the map's height,
and painted over the buttons at the bottom right.

| Window | Map | Legend, top to bottom | Buttons |
| --- | --- | --- | --- |
| 390 × 844 | 390 × 671 | 185 to 655 | 800 to 832, clear |
| 375 × 667 | 375 × 494 | 185 to 655 | 623 to 655, **hidden** |
| 320 × 568 | 320 × 395 | 185 to 655, cut off | 524 to 556, **hidden** |
| 812 × 375 | 812 × 276 | 111 to 581, cut off | 331 to 363, **hidden** |

A phone's own bars take part of its height, so a reader gets a window shorter than the first row's. The buttons
still answer, since the legend lets the pointer through, but nobody can see them. A tap on the legend's
text also reaches the mob beneath, and brings the codex over the map.

**Two fingers do not zoom.** Fingers moved from 60 to 180 px apart leave the scale as it was and shift
the map by 120 px. `touch-action: none` keeps the browser from zooming, and the map follows one pointer:
the second press restarts the pan from its own place.

**Zooming out from the whole map zooms in.** `zoomAt` keeps the scale at `MIN_SCALE`, 0.4, or above. The
whole map fits a phone at 0.195, and the route page of a 1280 × 720 window at 0.271. From there, the
*Zoom out* button gives 0.4. So would the first move of a pinch.

## Decisions

1. **The legend ends above the buttons, at every size**, and scrolls when it is taller than that.
   `2026-12-14-legend-on-small-screens-design.md` left a scrolling legend out of scope: it kept the legend
   closed on arrival, and did not measure it open.
2. **Where it does not open by itself, or where it scrolls, it is solid**: it takes the pointer, and has
   its own *Close* button. The reader asked for it there, and it covers most of the map. Elsewhere it is
   open for good, and still lets the pointer through (`pointer-events-none`).
3. **Two fingers zoom by as much as they move apart, and carry the map with them.** What was under the
   middle of both stays there. With one finger lifted, the other goes on panning.
4. **A pinch takes over a pan, a tap, a wait on a pull's number, and a stroke being drawn**, which is
   dropped. A drawing tool takes the one-finger pan away, so two fingers are the only way left to move the
   map. It does not take over an object or a pull's number being carried: a second finger does nothing beside
   an object, where it used to pan the map from under it, and still calls off a number in hand.
5. **Only fingers on the map count.** One resting on a side panel, the header or a solid legend neither
   makes a pair with a finger on the map nor keeps it from panning.
6. **The map zooms out to the whole of it**: the lowest scale is `MIN_SCALE`, or the fitted scale when
   that is lower.

## Where the code goes

- **`viewport.ts`**: `zoomAt` takes the container's size, which gives the lowest scale. `pinchTransform`
  is the arithmetic of a pinch.
- **`usePinch.ts`, new**, beside `usePullDrag.ts`: follows the fingers on the map, in the capture phase,
  since a drawing surface or a note keeps its press to itself. On a pinch it captures both pointers.
- **`DrawSurface.tsx`**: `abandon()`, on its ref, drops the stroke as `pointercancel` does. The browser's own
  `lostpointercapture` comes only at the first finger's next move, and not at all if it has not moved yet
  (logged in Chromium): the stroke would stay drawn meanwhile.
- **`DungeonMap.tsx`**: offers each touch to `usePinch` first. `Legend` measures whether it scrolls,
  rather than comparing the window with a height written down, since its height depends on the language.

## Out of scope

- A pinch under *Select* whose first finger lands on an object, which is a drag of that object.
- The notes' pins drawn over the legend of a large window, which lets the pointer through. A solid one is
  over them.
- Opening the legend by itself anywhere it does not today.

## Testing

- **`viewport.test.ts`**: the lowest scale on a small and on a large map; what a pinch keeps in place,
  with the fingers moving apart, together and sideways, and at both limits.
- **`DungeonMap.test.tsx`**: two fingers zoom; one of them lifted leaves the other panning; a pinch drops
  a stroke, and a wait on a number; it leaves a carried number alone. The legend is solid with a *Close*
  button in a small window or when it scrolls, and lets the pointer through elsewhere.
- **End to end**: `e2e/pinch.spec.ts`, with real touches on a phone, with and without a drawing tool.
  `e2e/layout.spec.ts`: with the legend open on a phone, upright and sideways, every button is on top and
  the legend scrolls to its end.
- By hand, on a real phone: Damien.
