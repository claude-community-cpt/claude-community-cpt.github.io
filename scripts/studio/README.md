# The 3D studio

Draws the 3D wallpapers and films the 3D Zoom backgrounds on the Downloads
page. It uses the home page's own mountain (`src/scripts/scene/`), so the
pictures always match the site.

You only need this to change those files. The videos need `ffmpeg` installed.

```bash
# Every 3D wallpaper, in every size (under a minute)
node scripts/studio/wallpapers.mjs

# Just one design, into another folder, to have a look
node scripts/studio/wallpapers.mjs /tmp/look city

# One Zoom background (several minutes)
node scripts/studio/videos.mjs day-to-night public/downloads/claude-cape-town-zoom-day-to-night.mp4

# One still from it, 26 seconds in
node scripts/studio/videos.mjs day-to-night still.png 26
```

- `wallpapers.mjs` has the designs: `dusk` (day turning to night), `table-bay`
  and `city`, and how each is laid out on a phone, a tablet and a wide screen.
- `videos.mjs` has the videos: `day-to-night`, `flight-day` and
  `flight-night`. Each is one minute and ends exactly where it starts.
- `studio.ts` is the page that draws one picture, and `open.mjs` opens it.

If a picture looks wrong, set `PLAYWRIGHT_CHROMIUM_PATH` to the Chrome or
Chromium you want it to use.

No writing in the videos: Zoom shows you your own background back to front.
Keep the files small, because every version stays in the repository's history
for good. If you change a design, update its picture in `src/assets/downloads/`
and any size in `src/pages/downloads.astro` too.

The other wallpapers and the Clawd videos are drawn by `scripts/wallpapers/`
and `scripts/zoom-background/`.
