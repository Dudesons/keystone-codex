# A link from each card to a tip form — design

Issue: [#140](https://github.com/Dudesons/keystone-codex/issues/140).

## The problem

A reader who knows something a card does not say has no way to tell us from the card. The app's
only links to the repository are in the footer (`src/components/SiteFooter.tsx`), and an
unwritten card looks like a short card: nothing on it says that nobody wrote it, or that the
reader could. Counted on 2026-12-25, the current season holds one tip across 260 cards.

## Decisions

Taken with the maintainer on 2026-12-27.

1. **The link opens an issue form, already filled with the dungeon and the mob**, not the card's
   file in GitHub's editor. A reader writes a sentence; a maintainer carries it into the card.
   The editor asks for YAML, a fork and a pull request, which is the contributor guide's path,
   not a player's.
2. **A fourth form, for a tip or a correction.** The question form has no place for a pull or a
   video, and its title says "Question".
3. **The link is on every card shown in full.** An unwritten card says so as well.
4. **The repository's address stays a constant**, in one place the footer reads too. A fork that
   deploys sends its readers here until it changes that line.
5. **One form, in English, for both languages.** GitHub does not translate a form, and a French
   twin would be a second file to keep in step. The form says, as the three others do, that
   French is welcome. What the site itself shows — the link's words, the contributor guide it
   points at — follows the reader's language.

## What GitHub does

From GitHub's documentation, read on 2026-12-27:

- **A form's text fields are filled from the address**, by the field's `id`
  ([creating an issue from a URL query](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue#creating-an-issue-from-a-url-query),
  [form schema, `id`](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema)).
  The documentation gives no example address. The maintainer opened
  `issues/new?template=mob-question.yml&dungeon=altar-of-fangs&mob=test+mob+%28259446%29` on
  2026-12-27 and saw both fields filled.
- **`template` names a file** of `.github/ISSUE_TEMPLATE/`.
- **A file can be attached in a `textarea`** (form schema, `textarea`), so a screenshot needs no
  field of its own kind.
- **A label the repository does not have is not put on the issue** (syntax for issue forms,
  `labels`). The form below names `tip`, which does not exist yet.
- **A reader with no session is sent to GitHub's sign-in page**, whose address carries the
  form's to return to. Seen on 2026-12-27; the return itself was not.

Not established: whether a `title` in the address replaces the form's own when both are given.
The design does not rely on it.

## What is built

### The form: `.github/ISSUE_TEMPLATE/tip.yml`

Named "I have a tip or a correction for a card", titled `Tip: `, labelled `tip`. It opens with
the note the other forms carry — write in French or in English — and says that no Markdown is
needed: a maintainer writes the tip into the card.

| `id` | Kind | Required | Asks for |
| --- | --- | --- | --- |
| `dungeon` | input | yes | The dungeon. Filled by the link. |
| `mob` | input | yes | The mob. Filled by the link. |
| `pull` | input | no | Which pull, or where on the map, when the tip is about one. |
| `tip` | textarea | yes | What the reader knows, or what the card gets wrong. |
| `media` | textarea | no | A link to a video, or a screenshot dropped in. |

`dungeon` and `mob` are the ids the three existing forms already use for those fields.

`config.yml`'s comment says three forms cover the cases; it becomes four.

### The addresses: `src/lib/repository.ts`

Pure, and the only file that names the repository:

- `REPO`, the constant `SiteFooter.tsx` holds today. The footer imports it.
- `guideUrl(locale)`: `CONTRIBUTING.md` for English, `CONTRIBUTING.<locale>.md` otherwise — the
  expression the footer computes inline today, moved here so the card and the footer share it.
- `tipFormUrl({ dungeon, mob })`: `<REPO>/issues/new?template=tip.yml&dungeon=…&mob=…`, encoded
  by `URLSearchParams`.

The card hands it what a maintainer needs to find the mob whatever language the reader has:

- `dungeon`: the dungeon's name as the reader sees it, then its slug — `Altar of Fangs
  (altar-of-fangs)`.
- `mob`: the mob's name as the reader sees it, then its id — `Rav'i (259445)`.

### On the card: `src/components/codex/MobCard.tsx`

A last block, under the tips, on a card shown in full — never in `compact`, where the prose and
the tips are hidden too:

- **A written card**: one quiet line, a link reading "Propose a tip or a correction".
- **An unwritten card** — no file, or a file `isStub` calls unwritten: a sentence, "Nobody has
  written this card yet.", the same link, and a second one to the contributor guide in the
  reader's language, "Write it yourself".

Both links open in a new tab, as the footer's do. Three strings are added, in `en.ts` and
`fr.ts`; the French ones say *tu* and use the word the dictionary already has for a tip.

## Testing

- **`repository.test.ts`**: the form's address for a mob — its template, its two values, a name
  with an apostrophe and one with an accent surviving the encoding. **The test reads the real
  `tip.yml`** with `yaml` and checks that every field the address fills is the `id` of an input
  of that form, and that the file `template` names exists: a renamed file or a renamed field
  fails the test instead of leaving a link that fills nothing. `guideUrl` names a file that
  exists at the repository's root, for every language of the site.
- **`MobCard.test.tsx`**: a written card carries the link with that mob's address and no
  "unwritten" sentence; in French the address carries the French names and the guide is the
  French one; an unwritten card carries the sentence and both links; a mob with no file does
  too; a compact card carries none of it.
- **`SiteFooter`'s tests** stay as they are: the footer's links do not change.
- **End to end**: on the production build, a real mob's card shows the link, and its address
  names the tip form, that dungeon and that mob's id. The suite does not follow the link:
  GitHub answers with its sign-in page, and a test must not depend on GitHub answering.

This departs from the issue, which asked for a test reading a real card's path. The link no
longer holds a card's path; the form's file and its field ids are what can go stale, so they are
what the test reads.

## Documentation

- `CONTRIBUTING.md` and `CONTRIBUTING.fr.md`, in the same commit: the recipe for a tip says that
  each card links to the form, for a reader who would rather not edit a file.
- `README.md`, where it says how the codex is edited: a reader can start from the card.
- `.claude/skills/testing/SKILL.md` lists the new suite and the cases added to the others.

## Out of scope

- **A link to the card's file in GitHub's editor.** Decision 1.
- **A way to send a tip without a GitHub account.** It needs somewhere to receive it, which a
  static site does not have.
- **A French form.** Decision 5.
- **The card's address on the site, in the form.** The dungeon's slug and the mob's id find it.
- **The repository as configuration.** Decision 4.
- **The `data` and `scaffold` labels**, which two existing forms name and the repository does
  not have. Their issues arrive unlabelled today; that is its own change.

## Known costs

- A reader needs a GitHub account, and meets the sign-in page first without a session.
- The form's labels and descriptions are in English for a French reader.
- The `tip` label has to be created in the repository, by the maintainer, for the form to put
  it on an issue.
- No test shows that GitHub still fills the fields: it is GitHub's behaviour, documented in one
  sentence and checked by hand once.
- Every card gains a line, written or not.
