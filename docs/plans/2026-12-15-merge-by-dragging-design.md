# Merging two pulls by dragging a number on the map — design

**Goal:** drag a pull's number onto another pull on the map, and the two become one pull.

**Issue:** Dudesons/keystone-codex#104, its second half. The first is
`docs/plans/2026-12-14-pull-selection-design.md`, which left this one a design of its own.

**Reference:** MDT at `ptr-12.2`, `Modules/PullLabels.lua`.

## What MDT does

- A left-button drag on a pull's label moves the label with the cursor. With a drawing tool picked, labels
  take no press (`:726-730`).
- The target is the label under the cursor, or else the smallest outline holding it (`dropTargetAt`,
  `:437-460`). Both pulls light up and a tooltip reads "Merge into pull N" (`followCursor`, `:463-479`).
- The drop merges the dragged pull alone into the target, whatever is selected, and selects the merged pull.
  If a live session changed the pulls meanwhile, it merges what it showed or nothing (`onDragStop`,
  `:591-602`).
- A click on a label selects its pull. MDT can give it the click because it places labels beside the mobs
  (`PlacePullLabels`, from `:743`).

## Measured

**Our numbers sit on the mobs.** A number is a disc of 22 map pixels at the centre of its pull's mobs, and
lets the pointer through. On the 125 pulls of the real exports in `src/lib/mdt/__fixtures__`:

| | |
| --- | --- |
| numbers covering the centre of a mob | 73 |
| mobs wholly under a number | 20 |
| numbers already inside another pull's outline | 5 |
| pulls of a single mob, whose number is dead centre on it | 4 |

**A number is small on a phone.** With the whole map fitted in 375 px, the disc is 9 px wide.

**A held finger clicks when it lifts.** In Chromium, with touch emulated, a finger held for 450 ms or 1200 ms
and lifted without moving still fires a `click` on the mob beneath, even when the map has captured the
pointer. A finger that moved fires none. Chromium sent no `contextmenu` there. Chrome on Android is expected
to send one on a long press, which this machine cannot reproduce.

**Undo does not cover pulls.** `Ctrl+Z` takes back drawings and markers only, so a merge made by accident
stays made.

## Decisions

1. **A plain click on a number does what it does today** (approved by Damien). The hover and the click reach
   the mob or the outline beneath, and only travel catches the number. Two alternatives were turned down.
   Selecting the pull, as MDT does, would put 20 mobs out of reach. Placing the numbers beside the mobs first
   would mean porting MDT's layout.
2. **A finger holds before it drags** (approved by Damien). The map's pan shares that finger, the outlines
   cover much of the map, and a merge cannot be undone. The other two were a drag that starts at once, as
   with a mouse, and no touch gesture at all.
3. **The map works out the press itself.** The numbers stay transparent to the pointer. The map compares the
   press with the numbers' places, so the browser's own hover and click go on as they are. Numbers that took
   the pointer would have to hand every hover and click on to whatever lies beneath.
4. **Nothing is aimed at until the pointer has left the number's place**, nor within 10 px of the press. MDT
   has no such rule. Five numbers in 125 start inside another pull's outline, where a tremble would be enough to
   merge. The 10 px are for a press by the number's edge, which leaves its place at the first tremble.
5. **The rest follows MDT:** the target, the dragged pull alone, the merged pull selected alone, and no drag
   while a tool is picked.

## Design

### Catching a number

| | Mouse or pen | Finger |
| --- | --- | --- |
| Reach | the drawn disc, 22 map pixels | the same, or 22 px on screen when that is more |
| Catches the number | travel of more than 4 px, the map's own threshold | 400 ms held |
| Before that | a release is a click, as today | travel of more than 10 px pans the map; a release is a tap |

- Two numbers in reach: the nearest is caught.
- A mouse press on a number no longer pans the map.
- The finger's wider reach costs no tap, since only a hold uses it. The 10 px apply to a finger on a number
  only, which rarely stays within 4 px while it holds. Elsewhere the pan keeps its 4 px.
- A press on a note's pin, a button or the legend's rows is theirs, even with a number beneath.

### While it is carried

- The number is drawn under the pointer, above everything else on the map. Its place keeps a faded copy.
- The dragged pull's outline lights as it does when its row is hovered in the panel. So does the target's,
  and the target's number gets a gold ring: a pull of a single mob has its outline hidden under its number.
- A label above the pointer reads "Pull 3", then "Merge into pull 4" once a pull is aimed at. In French,
  MDT's own words: "Fusionner avec le pull 4". The label tells a finger, which hides the number, that it
  holds one.
- **The target** is the number whose drawn disc holds the pointer, or else the smallest outline holding it.
  A pull of one mob is aimed at within 40 map pixels of it, the distance every other outline keeps. A pull
  with no mob is not on the map, and cannot be aimed at. Within 10 px of the press, on screen, nothing is
  aimed at either.
- The wheel and the buttons still zoom. The map keeps the pointer's place on screen and works out the place on
  the map at each render.

### Letting go

On a target, the dragged pull merges into it through `mergePull`, as from the pull's menu: the target's
colour stays. The merged pull is then the only one selected.

Anything else merges nothing, and the number goes back to its place:

- a drop on no pull, off the map or on a side panel lying over it, or back on the number's place;
- Escape;
- a second finger, or the browser taking the gesture back;
- a release the map never saw;
- a tool picked, or the Route tab left.

After a number was caught, the click that may follow the release is dropped, however the gesture ended, so no
mob joins or leaves a pull. So is the context menu of a held finger. After a cancel, the hand still down does
nothing until it lifts.

### In a session

`PullShape` gains the pull's `id`, and the drag holds that id rather than a position. The target is worked out
at each render from the pulls then on screen.

- A peer deletes the dragged pull, merges it away, or another route arrives: the gesture ends.
- A peer deletes the target: the label changes to what now lies under the pointer.
- A peer adds or moves pulls: the numbers in the label follow.

The drop merges the two pulls the last render showed, and only if the release is still on the target. A
release can come before the last move is drawn: if that move left the target, or reached another pull, nothing
merges.

### Where it lives

- **`src/components/map/pullDrag.ts`**, pure: which number a point catches, and which pull it aims at.
- **`src/components/map/usePullDrag.ts`**: the gesture, from press to release. It knows nothing of the pan.
- **`DungeonMap.tsx`** offers each press to the hook before its own pan, and draws what the hook says. It
  takes one new prop, `onMergePull(from, into)`. Without it, no number can be caught.
- **`DungeonPage.tsx`** gives that prop in Route mode with no tool picked: it merges, then selects
  `pullAfterMerge([from], into)`.

`useObjectDrag` is not reused. It starts from an element that takes the press, has no hold, and reports a
distance, where this reports a target.

### Telling the reader

The help under the route's pulls gains a sentence, in both languages: on the map, drag a pull's number onto
another pull to merge them, after holding it with a finger. The README says the same.

### Known limits

- **A merge cannot be undone**, as from the menu.
- **Under a number, a long press takes the number.** On Android, it freezes the mob's card everywhere else.
  With a finger, under a number means within 22 px of one. Measured on the 12 real routes of the fixtures, that
  is 51 % of all mobs with the whole map fitted on a 375 px phone, and 23 % at twice that zoom.
- **The map no longer pans from a number** with a mouse.
- **The map does not scroll** when a number is carried to its edge. The wheel zooms out meanwhile.
- **Never tried on a real phone.** The 400 ms, the 10 px and Android's long press are for Damien to try.

### Not in this pull request

- Dragging several selected pulls at once. MDT drags one.
- Placing the numbers beside the mobs, and giving them a click or a hover card of their own.
- A keyboard way to merge on the map: the pull's menu is it.
- Undo for pull actions.

## Testing

- **Unit (`pullDrag.test.ts`):** the nearest of two numbers; a finger's reach at two zooms; a number before an
  outline; the smaller of two outlines, and neither beside them; a pull of one mob, at 40 pixels and beyond;
  the dragged pull never aimed at; nothing aimed at from the number's place.
- **Component (`DungeonMap.test.tsx`):** with a mouse, a click on a number reaching the mob beneath, a drag
  that merges and does not pan, and each way to let go of nothing; with a finger, an early move that pans, a
  hold that merges, and a hold let go without moving that clicks nothing; a second finger; a context menu
  dropped while a number is held; no drag without `onMergePull`; a zoom during a drag.
- **Integration (`DungeonPage.test.tsx`), with a real peer:** the merged pull holding both pulls' mobs in the
  target's colour and selected alone, dragged up the list and down it; the dragged pull merging alone out of a
  selection of two; no drag with a tool picked or in the Codex tab; a peer deleting the dragged pull, deleting
  the target, and inserting a pull above both.
- **End-to-end (`e2e/pull-drag.spec.ts`):** in a real browser, a number dragged with the mouse, and one held
  then dragged with a finger at 375 × 812. Each merges the two rows of the list and the copied MDT string. A
  finger held and lifted changes nothing. Neither does a number dropped, at 768 × 1024, on the route panel over
  the map, right where the map holds another pull's number.

The coverage table of `.claude/skills/testing/SKILL.md` names what these add.
