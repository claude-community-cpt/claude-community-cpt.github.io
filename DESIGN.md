# Design system

How the Claude Community Cape Town website looks and sounds, and how to build
new pages that fit. To see every piece rendered, run `npm run dev` and open
`http://localhost:4321/styleguide/`. The style guide is a working reference for
people and for Claude when preparing a pull request; it is not part of the
published site.

- **Tokens** (colours, type, space, motion): `src/styles/tokens.css`
- **Shared styles and components** (buttons, pills, cards, fields): `src/styles/global.css`
- **Building blocks** (header, footer, event row, gallery, Luma embed): `src/components/`

The brand comes from the Claude Community kit: coral, ivory and ink, a light
display serif, pixel creatures and hand-drawn doodles. This document turns it
into rules for a website.

## Voice

Warm host, few words. Playful in the pictures, plain in the sentences.

- Short lines. "Talks and demos", "Hello, Cape Town", "Thank you, Cape Town".
- Speak to the room, in the second person.
- Sentence case everywhere. Capitals are only for the "CLAUDE COMMUNITY" wordmark.
- Simple verbs, no hype, no exclamation marks, no emoji.
- British spelling: "learnt", "artefact", "organisation".
- A button says what happens: "Register on Luma", "Apply to join".

## Colour

Three brand colours carry everything. Do not add others.

| Token | Value | Use |
| --- | --- | --- |
| `--coral` | `#d97757` | Big surfaces, primary buttons, date chips, underlines |
| `--ivory` | `#faf9f5` | Light background |
| `--ink` | `#141413` | Text and line art |

Components never use those three directly for text or backgrounds. They use
the semantic tokens, which switch between light and dark on their own:

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | ivory | `#1a1917` | Page background |
| `--bg-alt` | `#f0eee5` | `#242320` | Every other section |
| `--surface` | white | `#2a2926` | Cards, form fields |
| `--text` | ink | ivory | Body text |
| `--text-muted` | ink 72% | ivory 74% | Secondary text |
| `--text-faint` | ink 60% | ivory 62% | Captions, placeholders |
| `--line` | ink 12% | ivory 14% | Hairlines |
| `--accent-text` | `#a44e2d` | `#e69377` | Links and any small coral-coloured text |
| `--accent-tint` | `#f4ded2` | `#3c2b22` | Pill fill |
| `--on-accent` | ink | ink | Anything sitting on coral |

Rules:

1. **Text on coral is ink, never ivory.** Ivory on coral looks good at poster
   size but is too faint to read at body size (contrast 3.1 to 1; the minimum
   is 4.5 to 1). This is the one place the site departs from the slide deck.
2. **Coral is not a text colour on ivory.** Use `--accent-text` for links.
3. **Flat fills only.** No gradients, no blur, no transparency effects.
4. One background per section: `--bg`, `--bg-alt`, or coral (`.section-coral`).
   Use coral for at most two sections on a page.
5. The footer is ink in both themes.

### Light and dark

The site follows the visitor's system setting. The round switch in the header
overrides it and the choice is remembered in the browser. Technically:
`:root` declares `color-scheme: light dark`, every changing colour is written
once as `light-dark(light, dark)`, and the switch sets `data-theme` on `<html>`.

When you add a colour, add it to `tokens.css` with both values. Never write a
hex colour inside a page or component.

## Type

| Role | Token | Face | Where |
| --- | --- | --- | --- |
| Display | `--font-display` | Anthropic Serif Display, light (falls back to Lora) | `.hero-title`, `.display`, `.heading` |
| Label | `--font-label` | Anthropic Sans Display, semibold (falls back to Poppins) | `.title`, buttons, the wordmark |
| Body | `--font-body` | Poppins 400, 500, 600 | Everything else |
| Reading | `--font-serif` | Lora | `.prose`: event descriptions, long text |
| Caption | `--font-mono` | IBM Plex Mono | `.caption`: small ambient asides only |

The two display faces have one weight each. Do not fake bold or italic with them.
All fonts are served from this site; nothing loads from Google.

| Class | Size | Use |
| --- | --- | --- |
| `.hero-title` | 56 to 152px | The home page greeting. Nowhere else. |
| `.display` | 40 to 72px | The `h1` of a page. One per page. |
| `.heading` | 28 to 44px | Section titles (`h2`). |
| `.title` | 20 to 24px | Card, row and list titles (`h3`). |
| `.lede` | 17 to 20px | One intro paragraph under a title. |
| body | 16px | Default. |
| `.small` | 14px | Meta lines, notes. |
| `.wordmark` | 12px capitals | The lockup, and footer column titles. |

Sizes are fluid: they grow with the screen between a phone and a desktop, so
there are no type breakpoints to maintain. Keep text lines under about 62
characters (`max-width: var(--measure)`).

## Space and layout

- Use the space tokens (`--space-1` 4px up to `--space-9` 96px). Do not invent values.
- `.wrap` centres content at up to 76rem with a fluid gutter. Every section's
  content sits in one.
- `.wrap-narrow` has the same left edge and keeps forms and text at 44rem.
- `.section` gives a section its vertical padding. Add `.section-alt` or
  `.section-coral` for the background.
- Content is left-aligned. Only empty states are centred.
- Layouts are built to reflow without breakpoints where possible
  (`repeat(auto-fit, minmax(...))`). Check every new page at 390px wide.

## Shape

- Sections and colour blocks are square.
- Rounding belongs to components: 8px (chips, frames), 14px (cards, fields),
  20px (large tiles), pill (buttons, pills), 18px with a white edge (stickers).
- Hairlines are `1px solid var(--line)`. Doodle-style boxes are `2px solid` ink.
- Cards use `--shadow-card`. Stickers use `--shadow-sticker`. Nothing else has a shadow.

## Components

| Component | How to use it |
| --- | --- |
| Button | `<a class="btn btn-primary">`. Variants: `btn-primary` (coral), `btn-solid` (ink, for coral sections), `btn-outline`. Sizes: `btn-sm`, default, `btn-lg`. One primary button per section. |
| Text link | `<a class="textlink">` for a secondary action beside a button. |
| Pill | `<span class="pill">` for format; `pill pill-outline` for venue and status; `<a class="pill pill-link">` for a link that sits with pills. |
| Date chip | `<div class="date-chip"><b>05</b><span>Dec</span></div>`. Add `is-past` for past events. |
| Card | `<div class="card">` for forms and host cards. Do not put cards inside cards. |
| Field | `<label class="field"><span class="field-label">…</span><input class="field-input"></label>` |
| Two-column row | `<section class="split">` with a heading first and its content second: a narrow column for the heading, a wide one for the content, stacking on phones. Add `split-frame` when the content is the Luma frame. The privacy notice, event pages and upcoming events all use it, so their edges line up. |
| Sticker | `<Sticker name="coffee" width={160} />`, or `sticker="coffee"` on `PageHead`. The Clawd stickers live in `src/assets/brand/stickers/` and the name is the file name. It leans towards the pointer, and clicking flips it like a coin. Set `--tilt` between -8deg and 8deg. They are there for fun: one or two per page, never on top of text. |
| Spark | `<Spark size={24} />`. Takes the current text colour. |
| Event row | `<EventRow event={event} />`. Built from an event file. |
| Luma embed | `<LumaEmbed embedId="evt-…" title="…" />`. Rendered for upcoming events automatically. A past event shows a "View on Luma" link instead. |
| Gallery | `<Gallery folder="2026-08-27-claude-kickoff-build" />`. The photos of one event, shown on its page. A photo opens a full-screen view with previous and next arrows, arrow keys, swipe and a counter. |
| Photo strip | `<PhotoStrip folder="…" href="…" label="…" />`. The first few photos as one link. Past event rows add it automatically. |
| Command | `<Command code="claude --version" what="the check command" />`. Something to paste, with a Copy button. `what` is read out by screen readers. Add `words` for a sentence instead of a command. The page needs `src/scripts/build-day.ts` for the button to work. |
| Demo card | `<DemoCard demo={demo} />`. A demo with its screenshot, maker, idea and links. Built from the build-days repository. |
| Year round-up | `<YearRoundup events={events} />`. One year of past events as picture cards on the home page, each a link to its event page. The first photo in the event's gallery is the picture; without photos the card shows the date. The year, the words and the button to the year's story are `SITE.roundup` in `src/lib.ts`. |
| Year calendar | `<YearCalendar from="2026" to="2027" />`. A tear-off calendar beside the "Next up" words while nothing is on. The old year tears off as the visitor scrolls past. The years are `SITE.betweenEvents.years` in `src/lib.ts`. For coral sections. |
| Lean | Add `class="leans"` and `data-tilt="6"` to a card that is a link, and it leans up to that many degrees towards a mouse. Import `src/scripts/tilt.ts` in the component. For picture cards and tickets, not for text or forms. |
| Page head | `<PageHead title="…" lede="…" />` at the top of every page except home. |

## Illustration

Three registers, all from the brand kit. Use the files in `src/assets/brand/`
and never redraw them.

1. **Line doodles** (high five, speech bubbles, window and hand, globe): ink
   line with ivory fills, made for coral backgrounds.
2. **Pixel creatures**: coral, always with `image-rendering: pixelated`.
3. **Dither texture**: fields of small dots, as in the Table Mountain scene on
   the home page.

There is no icon set. Use words, or a plain text glyph. The theme
switch is a half-filled circle drawn in CSS, because the "◐" character looks
different on every device.

## Motion

Motion is for delight in one place and feedback everywhere else.

- **The one big moment** is the home page hero: the greeting rises, and Table
  Mountain grows out of the bay in 3D. Do not add a second showpiece to an
  ordinary page. See "The mountain" below. The year's story has a page to
  itself; see "The story page".
- **Feedback**: buttons press down 1px, underlines draw in, chips and tiles
  straighten on hover. Use `--speed-quick` (140ms) or `--speed-move` (420ms)
  with `--ease-out`. No bounces.
- **Scroll**: add `class="reveal"` to list items that should rise in as they
  appear. Use it for lists, not for every block.
- **Pages** cross-fade into each other, and the theme switch wipes outward
  from the button. Between a list and an event's page, the date, title and
  photo travel from the card to their new place. A new kind of event card
  joins in with `data-event={event.id}` on the card and `data-part="date"`,
  `"title"` or `"photo"` on its parts.
- For an animation tied to scrolling, use
  `animation-timeline: var(--on-scroll)`, not `view()`. The token's comment in
  `tokens.css` says why.
- Everything stops for visitors who ask their device to reduce motion. This is
  handled globally; if you write a JavaScript animation, check
  `prefers-reduced-motion` yourself.

### The mountain

The hero is the real Table Mountain, from satellite height measurements, seen
from across Table Bay and drawn in the site's dots.

- **Drag** turns the view, **scrolling** climbs over it, a **click** drops a
  strawberry, and the theme switch turns day into night with the city lit.
- It is drawn in `--text`, `--bg` and `--coral` only, so it follows the theme.
- Nothing in it may sit behind the greeting, and no cloud may sit on the mountain.
- It is an extra, not a need. The page loads first; the 3D (about 40 KB with
  its map) comes after, only where there is a graphics chip and data saving is
  off. Everyone else gets the flat drawing in `src/components/Scene.astro`,
  which must keep working on its own. A device that cannot keep up goes back
  to it by itself.
- It stops when it is off the screen or when the visitor presses Pause, and
  holds still with reduced motion.
- No 3D library. The code is in `src/scripts/scene/`: `play.ts` is what
  happens, `world.ts` is what is drawn, `shaders.ts` is how.
- The 3D wallpapers and Zoom backgrounds are the same mountain, drawn by
  `scripts/studio/`. All its movement repeats after `LOOP` in `world.ts`, so a
  video can end where it starts; keep any new movement in step with that.

### The story page

`/2026/` tells the community's first year in ten full-screen chapters, over a
3D Table Mountain with Clawd as the guide. It is the one page that sets the
usual layout aside:

- `<Base story>` sets the story's look. What the page puts in the `header` slot
  replaces the site header: here a bar with a step for each chapter and the
  wordmark as the way home. The site footer follows the last chapter.
- It has three skies, dusk (coral), day (ivory) and night, set by `data-sky` on
  a chapter. They are part of the story, so it looks the same in the light and
  the dark theme. Text on coral and ivory is ink; text on night is ivory.
- Its styles are in `src/styles/story.css` and load on that page only. Colours,
  fonts and spacing come from the tokens. The few sizes of its own are named at
  the top of that file.
- Like the mountain, the 3D is an extra. Without it, each chapter is a flat
  colour and the photos, buttons and card all still work. A phone that loses
  its graphics falls back to that and recovers by itself. A device that is too
  slow for the 3D falls back to it for good, and its card has no mountain.
- With reduced motion the scene holds still, and there are no fireworks.
- Sound is off until the visitor asks for it, and stops when they leave the tab.
- The code is in `src/scripts/story/`: `play.ts` is what happens, `scene.ts` is
  what is drawn, `card.ts` is the card. The camera stops in `scene.ts` are in
  the same order as the chapters, with the same skies, so change them together.
- A phone's address bar comes and goes. The picture is as tall as the screen
  without the bar, and a chapter as tall as the screen with it, so `measure()`
  in `play.ts` tells the scene what is in view. A test plays both.
- Check a change at 390 by 760, at 360 by 640, on a phone on its side, and in a
  laptop window about 700px tall. Each chapter except the card should fit. On a
  phone on its side a chapter may run a little past the screen and scroll.

## The build day page

`/build/` takes someone from an empty laptop to a demo in five stops up Table
Mountain. Clawd stands at the last stop they finished, and the sun rises as he
climbs. It is the only page with a second mountain, because there it shows
progress.

- The stops, their places and heights, and the trail are in `src/climb.ts`. The
  words of each stop are in `src/pages/build.astro`.
- The choice above the climb is there because it catches people out: the event's
  API credits need a Claude Platform account and Claude Code in the terminal.
  They don't work with a Claude.ai plan or in the desktop app. Keep it first.
- The starter prompts are in `src/prompts.ts`. "Open in Claude Code" links only
  work on a computer where Claude Code has been used once, so "Copy" is always
  beside them.
- Common errors and their fixes are in `src/fixes.ts`. When someone gets stuck
  on something new at an event, add it there.
- Progress and pasted errors stay in the visitor's browser. If that ever
  changes, change the privacy notice too.
- On a phone the mountain stays at the top as a strip and the site header
  scrolls away, so only one thing sticks.
- Commands change. Before each build day, check them against
  https://code.claude.com/docs/en/setup.

## The demos page

`/demos/` shows what people built, grouped by event. Nobody edits it by hand.

- The demos live in the [build-days repository](https://github.com/claude-community-cpt/build-days/tree/main/demos).
  `scripts/fetch-demos.mjs` reads them before each build and keeps only the
  screenshot and the words at the top of the README.
- A merged demo appears after the nightly build. To show it at once, open
  Actions, then "Deploy to GitHub Pages", and choose "Run workflow".
- Never host a demo's code on claudecapetown.com. A script on this address could
  read what the Table Mixer's host page keeps in the browser. A demo that is
  online lives on its maker's own site, and the card links to it.
- A demo without a complete README and screenshot is left out, with a line in
  the build log.

## Accessibility checklist for a new page

- One `h1` (`.display`), then `h2`, then `h3`, in order.
- Every image has `alt`. Decorative images have `alt=""`.
- Links and buttons say where they go. No "click here".
- It works with the keyboard and shows a focus ring.
- It reads well at 390px wide, in light and in dark.
- `npm test` passes: it runs automated accessibility checks on every page.
