// Clawd and the things he carries: pixel pictures, one letter per pixel, and the
// little cubes made from them. Clawd and the strawberry are the community kit's
// own pictures, pixel for pixel, with Clawd's basket left out so his claws are
// free for the other things.

const INKS: Record<string, string> = {
  c: "#dc8460", k: "#141413", d: "#c5633f", o: "#d97757", w: "#faf9f5", g: "#b8b5aa", G: "#5b5953",
  b: "#b9783f", B: "#93592b", h: "#4a2a18", y: "#f5b764", Y: "#c88f40", r: "#df5d61", n: "#6b3f22",
};

export const clawd = [
  "....cccccccccccccccc....",
  "....cccccccccccccccc....",
  "....cccccccccccccccc....",
  "....cckkcccccccckkcc....",
  "cccccckkcccccccckkcccccc",
  "cccccccccccccccccccccccc",
  "cccccccccccccccccccccccc",
  "cccccccccccccccccccccccc",
  "....cccccccccccccccc....",
  "....cccccccccccccccc....",
  "....cccccccccccccccc....",
  "....cccccccccccccccc....",
  "....cc..cc....cc..cc....",
  "....cc..cc....cc..cc....",
  "....cc..cc....cc..cc....",
  "....cc..cc....cc..cc....",
];
const berry = [
  ".......kk.......",
  ".......k........",
  ".......k........",
  "....odddoddd....",
  "...oddddoddddo..",
  ".ooddooddooddoo.",
  ".ooddooddooddoo.",
  ".dddodddkdddodd.",
  ".ddokddoddoddd..",
  "...ddookdookd...",
  "...ddookdookd...",
  "....odddoddd....",
  ".....kkoddd.....",
  ".......ddkk.....",
];
const cookie = [
  "....bbbbb....",
  "..bbbbhbbbb..",
  ".bbhbbbbbbbb.",
  ".bbbbbbbhbbb.",
  "bbbbhbbbbbbbb",
  "bhbbbbbhbbbhb",
  "bbbbbbbbbbbbb",
  "bbbhbbbbbhbbb",
  "bbbbbbhbbbbbb",
  ".bbbbbbbbbbb.",
  ".Bbbhbbbhbbb.",
  "..BBbbbbbBB..",
  "....BBBBB....",
];
const laptop = [
  ".GGGGGGGGGGGGGG.",
  ".GooooooooooooG.",
  ".GowwwoowwwwooG.",
  ".GooooooooooooG.",
  ".GoowwwwwoowooG.",
  ".GooooooooooooG.",
  ".GowwoowwwooooG.",
  ".GooooooooooooG.",
  ".GGGGGGGGGGGGGG.",
  "gggggggggggggggg",
  "gggggwwwwwwggggg",
];
const board = [
  "GGGGGGGGGGGGGG",
  "GkkkkkkkkkkkkG",
  "GkwwwwkkwwwwkG",
  "GkkkkkkkkkkkkG",
  "GkoooookkkkkkG",
  "GkkkkkkkkkkkkG",
  "GkwwwkkwwwwwkG",
  "GkkkkkkkkkkkkG",
  "GGGGGGGGGGGGGG",
];
const stick = [
  "wwkkwwkkwwkkww",
  "wkkwwkkwwkkwww",
];
const wand = [
  "...y...",
  ".y.y.y.",
  "..yyy..",
  "yyywyyy",
  "..yyy..",
  ".y.y.y.",
  "...k...",
  "...k...",
  "...k...",
  "...k...",
  "...k...",
  "...w...",
  "...w...",
];
const mug = [
  "nnnnnnnn....",
  "gggggggggg..",
  "gggggggg.gg.",
  "oooooooo..g.",
  "oooooooo..g.",
  "gggggggg.gg.",
  "gggggggggg..",
  "gggggggg....",
  ".gggggg.....",
];

type Cube = { x: number; y: number; z: number; ink: string; leg?: number };
type Shape = { cubes: Float32Array; tall: number; art: string[] };
export type Thing = "clawd" | "berry" | "cookie" | "laptop" | "board" | "stick" | "wand" | "mug";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Drops the cubes nobody can see and packs the rest: x, y, z, leg and covered sides, red, green, blue. */
function pack(cubes: Cube[]): Float32Array {
  const seen = new Map<string, Cube>();
  for (const c of cubes) seen.set(`${c.x},${c.y},${c.z}`, c);
  const near = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
  const covered = (c: Cube) => near.reduce((sum, [x, y, z], i) => {
    const other = seen.get(`${c.x + x},${c.y + y},${c.z + z}`);
    return sum + (other && (other.leg || 0) === (c.leg || 0) ? 2 ** i : 0);
  }, 0);
  const shown = [...seen.values()].map((c) => ({ ...c, sides: covered(c) })).filter((c) => c.sides !== 63);
  return new Float32Array(shown.flatMap((c) => [c.x, c.y, c.z, (c.leg || 0) + 8 * c.sides, ...rgb(INKS[c.ink])]));
}

/** Gives a picture depth. `depth(col, row, letter)` answers how far each pixel reaches: [from, to]. */
function deepen(rows: string[], depth: (col: number, row: number, letter: string) => [number, number]): Cube[] {
  const cubes: Cube[] = [];
  const middle = (Math.max(...rows.map((r) => r.length)) - 1) / 2;
  rows.forEach((row, line) => {
    [...row].forEach((ink, col) => {
      if (ink === ".") return;
      const [from, to] = depth(col, line, ink);
      for (let z = from; z <= to; z++) cubes.push({ x: col - middle, y: rows.length - 1 - line, z, ink });
    });
  });
  return cubes;
}

const clawdCubes = () => {
  const cubes: Cube[] = [];
  clawd.forEach((row, line) => {
    [...row].forEach((ink, col) => {
      if (ink === ".") return;
      const trunk = col >= 4 && col <= 19 && line < 12;
      const leg = line >= 12 ? 1 + [4, 8, 14, 18].indexOf(col - (col % 2)) : 0;
      const [from, to] = trunk ? [-5, 4] : [-2, 1];
      for (let z = from; z <= to; z++) cubes.push({ x: col - 11.5, y: 15 - line, z, ink: ink === "k" && z < to ? "c" : ink, leg });
    });
  });
  return pack(cubes);
};

const round = (rows: string[], fat: number) => (col: number, line: number): [number, number] => {
  const row = rows[line];
  const used = [...row].flatMap((ink, i) => (ink === "." ? [] : [i]));
  const half = Math.max(1, (used.at(-1)! - used[0] + 1) / 2);
  const centre = (used.at(-1)! + used[0]) / 2;
  const d = Math.round(Math.sqrt(Math.max(0, 1 - ((col - centre) / (half + 0.5)) ** 2)) * half * fat);
  return [-d, d];
};

function mugCubes() {
  // Turned on a wheel: a round cup, hollow at the top, with the handle on the side.
  const cubes: Cube[] = [];
  for (let y = 0; y < 9; y++) {
    const r = y === 0 ? 3.2 : 4.1;
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) {
        const d = Math.hypot(x, z);
        if (d > r) continue;
        if (y === 8 && d < 3.2) continue;
        cubes.push({ x, y, z, ink: y === 7 && d < 3.2 ? "n" : y === 4 || y === 3 ? "o" : "g" });
      }
    }
  }
  for (const [x, y] of [[5, 6], [6, 6], [7, 5], [7, 4], [7, 3], [6, 2], [5, 2]]) cubes.push({ x, y, z: 0, ink: "g" });
  return pack(cubes);
}

function laptopCubes() {
  const cubes = deepen(laptop.slice(0, 9), () => [0, 0]);
  cubes.forEach((c) => { c.y += 1; c.z = -3; });
  for (let x = -7.5; x <= 7.5; x++) for (let z = -3; z <= 7; z++) cubes.push({ x, y: 0, z, ink: z > -2 && z < 3 && Math.abs(x) < 7 ? ((x + z) % 2 ? "G" : "g") : "g" });
  return pack(cubes);
}

export const shapes: Record<Thing, Shape> = {
  clawd: { cubes: clawdCubes(), tall: 16, art: clawd },
  berry: { cubes: pack(deepen(berry, round(berry, 0.85))), tall: 14, art: berry },
  cookie: { cubes: pack(deepen(cookie, (_col, _row, ink) => (ink === "h" ? [-2, 2] : [-1, 1]))), tall: 13, art: cookie },
  laptop: { cubes: laptopCubes(), tall: 10, art: laptop },
  board: { cubes: pack(deepen(board, () => [-1, 0])), tall: 9, art: ["wwkkwwkkwwkkww", "..............", ...board] },
  stick: { cubes: pack(deepen(stick, () => [-1, 0]).map((c) => ({ ...c, x: c.x + 6.5 }))), tall: 2, art: stick },
  wand: { cubes: pack(deepen(wand, () => [0, 0])), tall: 13, art: wand },
  mug: { cubes: mugCubes(), tall: 9, art: mug },
};

/** The same picture, flat, for the card's stamps. */
export function paint(ctx: CanvasRenderingContext2D, name: Thing, x: number, y: number, size: number, ghost?: string) {
  const { art } = shapes[name];
  const [cols, rows] = [Math.max(...art.map((r) => r.length)), art.length];
  const px = size / Math.max(cols, rows);
  const [left, top] = [x + (size - cols * px) / 2, y + (size - rows * px) / 2];
  art.forEach((row, line) => [...row].forEach((ink, col) => {
    if (ink === ".") return;
    ctx.fillStyle = ghost || INKS[ink];
    ctx.fillRect(Math.floor(left + col * px), Math.floor(top + line * px), Math.ceil(px), Math.ceil(px));
  }));
}
