// Turns the site's own pixel art into little cubes: Clawd with his basket, and
// the strawberries. The pixels come from the brand pictures (src/voxels.ts), so
// these are those pictures given depth.
import type { PixelArt } from "../../voxels";

type Cube = { x: number; y: number; z: number; leg: number; colour: string };

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Drops the cubes nobody can see, and packs the rest: x, y, z, leg, red, green, blue. */
function pack(cubes: Cube[]): Float32Array {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const taken = new Set(cubes.map((c) => key(c.x, c.y, c.z)));
  const hidden = (c: Cube) =>
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([x, y, z]) => taken.has(key(c.x + x, c.y + y, c.z + z)));
  return new Float32Array(cubes.filter((c) => !hidden(c)).flatMap((c) => [c.x, c.y, c.z, c.leg, ...rgb(c.colour)]));
}

/** Clawd faces +z. His feet are at y = 0 and x = 0 is the middle of the picture. */
export function clawdCubes(art: PixelArt): Float32Array {
  const cubes: Cube[] = [];
  const [skin] = art.palette;
  const height = art.rows.length;
  const text = art.rows.join("");
  // The two colours of his body are the first two in the picture; the rest is the basket.
  const isBody = (letter: string) => letter === "a" || letter === "b";
  const top = art.rows[0];
  const [left, right] = [top.indexOf("a"), top.lastIndexOf("a")];
  const legsFrom = art.rows.findIndex((row, y) => y > 4 && /a +a/.test(row.slice(left)));
  if (!text.trim() || legsFrom < 0) return new Float32Array();

  art.rows.forEach((row, line) => {
    const y = height - 1 - line;
    let leg = 0;
    for (let col = 0; col < art.columns; col++) {
      const letter = row[col] ?? " ";
      const x = col - (left + right) / 2;
      const add = (from: number, to: number, colour: string, part = 0) => {
        for (let z = from; z <= to; z++) cubes.push({ x, y, z, leg: part, colour });
      };
      const inTrunk = col >= left && col <= right && line < legsFrom;
      const isLeg = line >= legsFrom && col >= left && col <= right;
      if (isLeg && letter === "a" && row[col - 1] !== "a") leg += 1;

      if (inTrunk) add(-5, 4, skin); // solid behind the basket too
      else if (isLeg && (letter === "a" || col < left + 2)) add(-2, 1, skin, Math.max(1, leg));
      else if (isBody(letter)) add(-2, 1, skin); // arms
      if (letter === "b") add(4, 4, art.palette[1]);
      if (letter !== " " && !isBody(letter)) {
        const handle = line < legsFrom - 2;
        add(handle ? 5 : 3, handle ? 6 : 9, art.palette[letter.charCodeAt(0) - 97]);
      }
    }
  });
  // An eye is painted on, not stuck on: it replaces the skin where they meet.
  const seen = new Map<string, Cube>();
  for (const cube of cubes) seen.set(`${cube.x},${cube.y},${cube.z}`, cube);
  return pack([...seen.values()]);
}

/** A strawberry, rounded: the middle of the picture is the thickest part. */
export function berryCubes(art: PixelArt): Float32Array {
  const cubes: Cube[] = [];
  const height = art.rows.length;
  const middle = (art.columns - 1) / 2;
  art.rows.forEach((row, line) => {
    const used = [...row].flatMap((letter, col) => (letter === " " ? [] : [col]));
    if (!used.length) return;
    const half = Math.max(1, (used.at(-1)! - used[0] + 1) / 2);
    const centre = (used.at(-1)! + used[0]) / 2;
    for (const col of used) {
      const depth = Math.round(Math.sqrt(Math.max(0, 1 - ((col - centre) / (half + 0.5)) ** 2)) * half * 0.85);
      for (let z = -depth; z <= depth; z++) {
        cubes.push({ x: col - middle, y: height - 1 - line, z, leg: 0, colour: art.palette[row.charCodeAt(col) - 97] });
      }
    }
  });
  return pack(cubes);
}
