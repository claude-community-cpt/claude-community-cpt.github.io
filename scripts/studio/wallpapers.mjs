// Draws the 3D wallpapers on the Downloads page. See README.md in this folder.
//   node scripts/studio/wallpapers.mjs [folder] [design]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { openStudio } from "./open.mjs";

const out = process.argv[2] ?? "public/downloads/wallpapers";
const only = process.argv[3];

// Width by height, the same sizes as scripts/wallpapers/render.cjs.
const sizes = ["1290x2796", "1440x3200", "2048x2732", "3456x2234", "3840x2160", "3440x1440", "5120x1440"];

/** The cable cars well apart, and the sea in a pleasing pattern. */
const time = 2.6;

/** Every design, laid out for one shape of screen. */
function designs(width, height) {
  const shape = width / height;
  const phone = shape < 0.6;
  const tall = shape < 1;
  const scale = tall ? width / (phone ? 430 : 820) : height / 900;

  // From across Table Bay, low over the water.
  const bay = {
    time,
    scale,
    yaw: 0,
    pitch: 0.12,
    target: [tall ? (phone ? -0.35 : -0.1) : 0.1, 0, 0.2],
    across: phone ? 4.8 : tall ? 7 : shape * 5.1,
    centre: [0.5, phone ? 0.3 : tall ? 0.3 : 0.25],
    sun: phone ? [0.74, 0.49, 32] : tall ? [0.67, 0.5, 40] : [0.5 + 0.21 / shape, 0.56, 42],
    moon: phone ? [0.76, 0.62, 30] : tall ? [0.76, 0.72, 40] : [0.5 + 0.52 / shape, 0.8, 38],
    clouds: phone ? [[0.24, 0.66], [0.72, 0.72]] : tall ? [[0.22, 0.78], [0.6, 0.66]] : [[0.5 - 0.55 / shape, 0.86], [0.5 + 0.2 / shape, 0.78], [0.5 - 0.2 / shape, 0.7]],
    birds: phone ? [0.4, 0.56] : tall ? [0.36, 0.62] : [0.5 - 0.42 / shape, 0.72],
  };

  // From the air over the harbour, looking down on the City Bowl.
  const city = {
    time,
    scale,
    yaw: phone ? 0.45 : 0.6,
    pitch: phone ? 0.58 : tall ? 0.62 : 0.42,
    target: [phone ? 0.2 : -0.1, 0, phone ? 0 : tall ? 0.4 : 0.2],
    across: tall ? 7 : shape * 5.5,
    centre: [0.5, tall ? 0.42 : 0.37],
    sun: null,
    moon: null,
    clouds: [],
    birds: null,
  };

  // The bay again, with night arriving: from the right on a wide screen, and
  // from the ground up on a tall one, where the top is kept plain for the clock.
  const dusk = {
    ...bay,
    sun: tall ? [0.72, 0.66, phone ? 32 : 40] : [0.5 - 0.6 / shape, 0.74, 42],
    moon: tall ? null : bay.moon,
    birds: tall ? [0.3, 0.7] : [0.5 - 0.25 / shape, 0.86],
    clouds: tall ? [] : [[0.5 - 0.75 / shape, 0.5]],
  };
  const arrives = tall ? { way: "down", from: 0.38, to: 0.56 } : { way: "across", from: 0.5 - 0.08 / shape, to: 0.5 + 0.36 / shape };

  return [
    { name: "table-bay-day", shot: bay, time: "day" },
    { name: "table-bay-night", shot: bay, time: "night" },
    { name: "city-day", shot: city, time: "day" },
    { name: "city-night", shot: city, time: "night" },
    { name: "dusk", shot: dusk, time: arrives },
  ];
}

mkdirSync(out, { recursive: true });
const studio = await openStudio();
for (const size of sizes) {
  const [width, height] = size.split("x").map(Number);
  for (const { name, ...picture } of designs(width, height)) {
    if (only && !name.startsWith(only)) continue;
    const file = join(out, `claude-cape-town-${name}-${size}.png`);
    // The picture has few colours, so a short palette keeps the file small.
    const info = await sharp(await studio.draw({ width, height, ...picture }))
      .png({ palette: true, colours: 24, dither: 0, effort: 10 })
      .toFile(file);
    console.log(file, `${Math.round(info.size / 1024)} KB`);
  }
}
await studio.close();
