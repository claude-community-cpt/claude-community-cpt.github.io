// Films the 3D Zoom backgrounds on the Downloads page. See README.md in this folder.
//   node scripts/studio/videos.mjs <design> <file.mp4> [from second] [to second]
// A file name that ends in .png gets one still, taken at [from second].
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { openStudio } from "./open.mjs";

const [, , design, file, from = "0", to = "60"] = process.argv;
// Zoom sends 720p on most accounts, and a bigger picture makes a much bigger file.
const width = 1280;
const height = 720;
const seconds = 60;
const fps = 24;
/** The scene repeats exactly after this many of its own seconds (LOOP in world.ts). */
const loop = 20 * Math.PI;
const turn = Math.PI * 2;

/** 0 before a, 1 after b, and a smooth change in between. */
function ease(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Each design says what the camera sees at one moment of the loop. */
const designs = {
  // The view over Table Bay. Night falls from the top of the sky at half time
  // and lifts again from the horizon before the loop starts over.
  "day-to-night": (t) => {
    // How dark it is: 0 day, 1 night.
    const night = ease(22, 31, t) - ease(51, 60, t);
    const edge = night * 1.6;
    // The sun climbs, crosses the day and sinks behind the mountain; the moon follows it.
    const sunUp = ease(50, 60, t) + (t < 30 ? 1 : 0) - (t < 30 ? ease(14, 29, t) : 0);
    const moonUp = ease(23, 36, t) - ease(46, 57, t);
    return {
      time: night <= 0 ? "day" : night >= 1 ? "night" : { way: "down", from: edge, to: edge - 0.6, pitch: 15 },
      shot: {
        yaw: 0,
        pitch: 0.12,
        target: [0.1, 0, 0.2],
        across: 9.2,
        centre: [0.5, 0.36],
        sun: [0.76, 0.5 + 0.34 * sunUp, 50],
        moon: [0.76, 0.5 + 0.34 * moonUp, 44],
        clouds: [[0.13, 0.9], [0.3, 0.78], [0.62, 0.92]],
        birds: [0.22, 0.7],
      },
    };
  },
  // Drifting round the mountain from the air, and back.
  "flight-day": (t) => ({ time: "day", shot: flight(t) }),
  "flight-night": (t) => ({ time: "night", shot: flight(t) }),
};

function flight(t) {
  const swing = -Math.cos((turn * t) / seconds);
  return {
    yaw: 0.25 + 0.42 * swing,
    pitch: 0.36,
    target: [0, 0, 0.1],
    across: 9.6,
    centre: [0.5, 0.48],
    sun: null,
    moon: null,
    clouds: [],
    birds: null,
  };
}

// Keeps the ivory and the near-black exactly as they are on the site.
const colours = "format=gbrp,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p";

const still = file.endsWith(".png");
const studio = await openStudio();
const draw = (t, type) => {
  const { time, shot } = designs[design](t);
  return studio.draw({ width, height, time, shot: { ...shot, time: (t / seconds) * loop, scale: height / 900 } }, type);
};

if (still) {
  writeFileSync(file, await draw(Number(from), "image/png"));
} else {
  const ffmpeg = spawn(
    "ffmpeg",
    [
      ...["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-"],
      ...["-vf", colours],
      ...["-c:v", "libx264", "-preset", "slow", "-crf", "30", "-x264-params", "chroma-qp-offset=-6:aq-mode=3", "-profile:v", "high", "-level", "4.1", "-g", "480"],
      ...["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"],
      ...["-movflags", "+faststart", "-an", file],
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = once(ffmpeg, "close");
  for (let frame = Math.round(from * fps); frame < Math.round(to * fps); frame++) {
    if (!ffmpeg.stdin.write(await draw(frame / fps, "image/jpeg"))) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  await done;
}
await studio.close();
