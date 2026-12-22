// The page that draws one exact view of the 3D mountain. It uses the website's
// own scene (src/scripts/scene/), so the pictures always match the site.
import { createWorld, type Cast, type Shot } from "../../src/scripts/scene/world";
import type { PixelArt } from "../../src/voxels";

/**
 * Night coming over a day picture as growing dots. Each number is how far
 * across (or up) the picture night starts and where it is complete, 0 to 1.
 */
export interface Dusk {
  /** The way it spreads: "across" from the right, "down" from the top. */
  way: "across" | "down";
  from: number;
  to: number;
  /** Space between the dots. 8 unless set; larger dots make a smaller video. */
  pitch?: number;
}
export interface Picture {
  width: number;
  height: number;
  shot: Omit<Shot, "night">;
  /** "day", "night", or both with night spreading over the day. */
  time: "day" | "night" | Dusk;
  cast?: Cast;
}

declare global {
  interface Window {
    art: { clawd: PixelArt; berry: PixelArt };
    draw: (picture: Picture) => void;
  }
}

const gl = document.createElement("canvas");
document.body.append(gl);
const paper = document.querySelector<HTMLCanvasElement>("#paper")!;
const pen = paper.getContext("2d", { willReadFrequently: true })!;
const root = document.documentElement;
const world = (await createWorld({ canvas: gl, ...window.art, still: false, force: true }))!;

const nobody: Cast = { clawd: { x: -999, y: 0, size: 0, yaw: 0 }, berries: [] };

function drawOne(night: 0 | 1, { width, height, shot, cast }: Picture) {
  if (gl.width !== width) gl.width = width;
  if (gl.height !== height) gl.height = height;
  root.dataset.theme = night ? "dark" : "light";
  world.readColours();
  world.render(0, cast ?? nobody, { ...shot, night });
}

/** The outline of every dot of night. */
function nightDots({ way, from, to, pitch: space = 8 }: Dusk, width: number, height: number, scale: number) {
  const pitch = space * scale;
  const path = new Path2D();
  for (let row = 0; row * pitch < height + pitch; row++) {
    for (let col = 0; col * pitch * 2 < width + pitch * 2; col++) {
      const x = (col * 2 + (row % 2)) * pitch;
      const y = row * pitch;
      const along = way === "across" ? x / width + (y / height - 0.5) * 0.12 : y / height;
      const cover = Math.min(1, Math.max(0, (along - from) / (to - from)));
      if (cover <= 0) continue;
      // At full size the dots overlap and leave no gaps.
      const radius = pitch * 1.03 * cover ** 0.8;
      path.moveTo(x + radius, y);
      path.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
  return path;
}

window.draw = (picture) => {
  const { width, height, time, shot } = picture;
  if (paper.width !== width) paper.width = width;
  if (paper.height !== height) paper.height = height;
  drawOne(time === "night" ? 1 : 0, picture);
  pen.drawImage(gl, 0, 0);
  if (typeof time === "string") return;
  drawOne(1, picture);
  pen.save();
  pen.clip(nightDots(time, width, height, shot.scale));
  pen.drawImage(gl, 0, 0);
  pen.restore();
};
root.dataset.ready = "true";
