# A description, an icon and a title per page — design

Issue: [#141](https://github.com/Dudesons/keystone-codex/issues/141).

## The problem

`index.html` carries a title and nothing else. A link to the site pasted in a chat shows no
description and no image, the browser tab has no icon, and every tab and history entry reads
"Keystone Codex" whichever page it holds. `public/` has no file at its top level, and
`document.title` is set nowhere under `src/`.

## Decisions

Taken with the maintainer on 2026-12-27.

1. **The preview is built for Discord**, where the site's links are pasted.
2. **The icon and the preview image are a mark drawn for the site**: a keystone pierced by a
   keyhole, in the site's gold on its dark ground. Nothing else in the repository is ours to use
   as a logo (`NOTICE.md`).
3. **A mob's card names the mob in the title.** Ten cards visited are ten entries a reader can
   tell apart in the history.
4. **The preview image is the mark alone, shown small beside the text**, not a wide banner with
   the site's name. A banner with words would be rendered with whatever fonts the building
   machine has; plain shapes give the same image everywhere. The name is in the preview's text.
5. **The build is told the site's address at deploy time** and writes it nowhere in the
   repository. Without it, the page carries no image tag.

## What Discord reads

From Discord's own documentation of link previews
(<https://docs.discord.com/developers/link-previews/overview>, read on 2026-12-27; it says
previews "are subject to change"):

- **No code is executed**, and nothing after `#` reaches a server. With hash routing, every link
  to the site gives one preview: that of `index.html`. A dungeon's or a mob's name can be in the
  browser tab, never in the preview. The issue already says so; this confirms it.
- **Tags**: `og:site_name` is shown above the title, `og:title` is the title (cut at 70 bytes),
  `og:description` the text (cut at 350 bytes), `theme-color` the accent colour. `<title>` and
  `<meta name="description">` are a fallback, used as a pair and only when the page has neither
  an Open Graph nor a Twitter title and description.
- **The image must be given by an absolute address.** "Relative URLs must start with `/`", which
  from `https://dudesons.github.io/keystone-codex/` would point at the root of the host, outside
  the site.
- **Formats**: `.png`, `.gif`, `.jpg`, `.jpeg`, `.webp`, `.avif`. No SVG.
- **Layout**: a title, a description and an image give text with a small image; only
  `twitter:card` = `summary_large_image` makes it large. The small one is what decision 4 wants,
  so no `twitter:card` is written.
- **`og:image:width` and `og:image:height`** spare Discord a fetch to measure the image.
- **Cache**: about 30 minutes. A new query string, such as `?v=2`, has the link read again.

Not established: whether Discord reads `og:url`, and whether its crawler honours `robots.txt`.

## What is built

### The head, in `index.html`

Static, so a crawler that runs no code reads it:

```html
<meta name="description" content="…" />
<meta name="theme-color" content="#e0b552" />
<meta property="og:site_name" content="Keystone Codex" />
<meta property="og:title" content="Mythic+ dungeons: maps, mobs and routes" />
<meta property="og:description" content="…" />
<meta property="og:type" content="website" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
```

One description for both tags, in English — the site's default language, and the only one a
static page can carry:

> Mythic+ dungeon codex for World of Warcraft: every pack on the map, what each mob does, and a
> route editor that imports and exports Mythic Dungeon Tools routes.

`#e0b552` is `--color-gold-400` (`src/index.css`). `og:type` changes nothing in Discord; it is
one of the four properties the Open Graph protocol requires, with `og:url` and `og:image` below.

### The mark

`public/favicon.svg`, 64 units square: a dark rounded square (`#111520`, `--color-ink-900`), a
gold keystone (`#e0b552`), and a keyhole cut into it. Shapes only, no text.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#111520"/>
  <polygon points="16,12 48,12 41,52 23,52" fill="#e0b552"/>
  <circle cx="32" cy="27" r="5" fill="#111520"/>
  <polygon points="29.5,30 34.5,30 36,42 28,42" fill="#111520"/>
</svg>
```

At 16 px the keyhole is lost and the gold wedge remains, which is enough for a tab.

### The build's part: `src/build/siteHead.ts`

A Vite plugin beside `codexData` and `mapCards`, with two jobs:

- **It emits `icon.png`**, 512 px square, rendered from `public/favicon.svg` with `sharp` — the
  encoder `mapCards` already uses. Derived at build time and never committed, as the home cards
  are. The file keeps a fixed name, with no content hash: its address is written in a tag that a
  chat reads, and has to be predictable.
- **It adds tags to the page** through `transformIndexHtml`:
  - always, `<link rel="apple-touch-icon" href="./icon.png" />`, for a phone's home screen;
  - when the site's address is known, `og:url`, `og:image` with the absolute address of
    `icon.png`, `og:image:width` and `og:image:height` (512 each).

The tags come from a pure function, `headTags(siteUrl)`, which is what the unit tests call.

### The site's address

The plugin reads `SITE_URL` from the environment of the build. `deploy.yml` gains a step,
`actions/configure-pages`, whose output `base_url` is "GitHub Pages site full base URL", for
example `https://octocat.github.io/my-repo` (read in the action's `action.yml`), and passes it to
the *Build* step as `SITE_URL`. A fork that deploys gets its own address; nothing names this
repository's.

A trailing slash is added when missing, so the image's address is `<SITE_URL>/icon.png` either
way. Unset — a local build, CI, a preview — the page has no `og:image` and no `og:url`, and a
pasted link shows a title and a description with no image.

### A title per page

`src/lib/pageTitle.ts`, pure: `pageTitle(parts)` joins what a page hands it and ends with the
site's name. A hook, `usePageTitle`, writes the result to `document.title` when it changes; each
page calls it with its own parts, so a change of language retitles the page.

| Address | Title |
| --- | --- |
| `/` | Keystone Codex |
| `/tips` | Tips — Keystone Codex |
| `/d/<slug>` | Altar of Fangs · Overview — Keystone Codex |
| `/d/<slug>/codex` | Altar of Fangs · Codex — Keystone Codex |
| `/d/<slug>/codex/mob/<npcId>` | Rav'i — Altar of Fangs · Codex — Keystone Codex |
| `/d/<slug>/route` | Altar of Fangs · Route — Keystone Codex |
| `/d/<slug>/route/briefing` | Altar of Fangs · Briefing — Keystone Codex |

- The dungeon's and the mob's names are in the reader's language, as the page shows them. The
  tab's word comes from the existing keys `tab.overview`, `tab.codex`, `tab.route`,
  `view.briefing` and `tipsIndex.title`: no string is added.
- "Keystone Codex" is a name, not a string to translate: a constant, shared with nothing else
  today.
- An `npcId` that names no mob of the dungeon gives the codex's title, without a mob.
- An unknown dungeon, and any address the route table sends home, has the site's name alone.

## Testing

- **`pageTitle.test.ts`**: each shape of title — the site alone, a page, a dungeon and its tab, a
  mob before them.
- **`siteHead.test.ts`**: `headTags` without an address gives the touch icon alone; with one, the
  absolute image address, its two sizes and `og:url`; an address with and without a trailing
  slash give the same tags. The PNG the plugin renders from the committed SVG is 512 px square.
- **`App.test.tsx`**: the title of each route of `src/App.tsx`, in English, on the first dungeon
  of the pool; one dungeon page in French; a mob's card; a title that follows a change of route.
- **End to end, `e2e/head.spec.ts`**, on the production build: the served page carries the
  description and the Open Graph tags; `icon.png` answers as a PNG at the absolute address
  `og:image` gives; `favicon.svg` answers; the title follows the reader from the home page to a
  dungeon and to a mob's card. The suite's build is given `SITE_URL` in `playwright.config.ts`,
  as it is given `VITE_COLLAB_URL`, so the image tag is exercised.

No test can show that Discord draws the preview: only Discord can. After the deploy the
maintainer pastes the link there, or reads it in Discord's embed debugger.

## Documentation

- `README.md`: the deployment section says the build takes the site's address from the workflow.
- `.claude/skills/testing/SKILL.md` lists the new suites.

## Out of scope

- **A preview per dungeon or per mob.** It needs an address per page that a server answers,
  which hash routing does not give. The issue excludes it.
- **A web manifest**, and icons at every size a platform may ask for.
- **A wide preview banner**, for the reason of decision 4.
- **Other chats.** The tags are the Open Graph ones, so others will read most of them; none was
  checked.

## Known costs

- While a page loads, or while the load failure's or the crash screen shows, the tab keeps the
  title of the page before.
- A local build and CI produce a page without `og:image`: the tag is only seen on a deploy, or in
  the end-to-end suite.
- The description exists in English only.
- Discord shows the old preview for about thirty minutes after a deploy.
