# Wallpapers

Three of the wallpapers on the Downloads page (`public/downloads/wallpapers/`)
are drawn by `wall.html`, which lays each design out to fit whatever size the
browser window is. `render.cjs` photographs every design, in day and night, at
each screen size, and saves them as small PNG files.

They are `mountain` (the home page scene), `plate` (our name over a little
Table Mountain) and `stickers` (the Clawd stickers). The 3D wallpapers come
from `scripts/studio/`.

You only need this to change the wallpapers.

```bash
node scripts/wallpapers/render.cjs
```

It takes about a minute and replaces every file. To look at one design without
rendering, open `wall.html?design=plate&theme=dark` in a browser and resize
the window.

The drawings use the fonts in `public/fonts/` and the pictures in
`src/assets/brand/`, so a new sticker added there can be added to the list in
`wall.html`.

Keep the files small: every version stays in the repository's history for
good. If you change a design, update its pictures in `src/assets/downloads/`
too. If you change the sizes, change the list in `src/pages/downloads.astro`
to match.
