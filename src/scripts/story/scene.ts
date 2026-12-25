// Draws Table Mountain from real heights, with Clawd walking through the year on it.
// Plain WebGL 2, no library. Kilometres: x east, y up, z south. We look south from Table Bay.
import { AREA } from "../scene/area.mjs";
import { Program, clamp, layout, mix } from "../scene/gl";
import { loadMap } from "../scene/map";
import { clawd as clawdArt, shapes, type Thing } from "./models";
import * as shaders from "./shaders";

type Vec3 = [number, number, number];
/** A place on the map: kilometres east and south of its middle. */
type Spot = [number, number];
type Place = "summit" | "roamwork" | "school" | "signal" | "lion" | "devil";
export type Sky = "coral" | "day" | "night";
interface Colours {
  page: Vec3; dot: Vec3; warm: Vec3; pale: Vec3; sun: Vec3; edge: Vec3;
  /** 0 to 1: how much of the night, the city lights and the stars show. */
  night: number; lamps: number; stars: number;
  /** How thick the pale edge round Clawd is, in cubes. */
  edgeBy: number;
}
interface Stop {
  sky: Sky;
  at: Place;
  /** How tall Clawd is, in kilometres. */
  size: number;
  /** What he carries. A ring is all of the things, circling him. */
  prop?: Thing | "ring";
  across: [number, number];
  yaw: number; pitch: number; dist: number;
  look?: Vec3;
  /** Kilometres to keep in view above and below the target, on a phone. */
  fit?: [number, number];
  foot?: boolean;
  /** The chapter with the coffee tables, where Clawd fits in under them on a phone. */
  tables?: boolean;
  centre: [Spot, Spot];
}
interface Camera {
  right: Vec3; up: Vec3; forward: Vec3; eye: Vec3;
  focal: number; dist: number; kmPx: number;
  centre: Spot; w: number; h: number; opening: number;
}
interface View {
  target: Vec3; across: number; yaw: number; pitch: number; dist: number; centre: Spot;
}
interface Pose {
  at: Vec3; size: number;
  /** Which way he faces, or null to face the reader. */
  face: number | null;
  moving: boolean; near: number; hold: number;
}
type Kind = "ball" | "ring" | "pop" | "2027" | "clawd";
interface Spark { to: Vec3; ink: Vec3; life: number; size: number }
interface Burst { middle: Vec3; bits: Spark[]; start: number; kind: Kind; gravity: number }
interface Rocket { from: Vec3; to: Vec3; start: number; ms: number; then: { kind: Kind; reach: number; inks: Vec3[] } }
/** One loose dot: place, radius in pixels, colour and how solid it is. */
type Dot = [Vec3, number, Vec3, number];

export type Scene = NonNullable<Awaited<ReturnType<typeof createScene>>>;

export interface SceneOptions {
  /** Reduced motion: the picture holds still. */
  still: boolean;
  /** Draw in full even on a computer without a graphics chip. Used by the tests. */
  force?: boolean;
}

/** Answers null where there is no graphics chip, and the story then shows its flat pages. */
export async function createScene(canvas: HTMLCanvasElement, { still, force = false }: SceneOptions) {
  const { columns: COLS, rows: ROWS } = AREA;
  const CELL = AREA.cell / 1000;
  /** Heights are drawn taller than life, as on the home page. */
  const TOP = (AREA.top / 1000) * 1.5;

  const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
  /** Works on the three numbers of a place or a colour one at a time. */
  const each = (v: Vec3, f: (n: number, i: number) => number) => v.map(f) as Vec3;

  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: !force,
  });
  if (!context) return null;
  const gl: WebGL2RenderingContext = context;

  /* ---- The heights ---- */
  const picture = await loadMap();
  const pen = Object.assign(document.createElement("canvas"), { width: COLS, height: ROWS }).getContext("2d", { willReadFrequently: true })!;
  pen.drawImage(picture, 0, 0);
  const map = pen.getImageData(0, 0, COLS, ROWS).data;
  const heightAt = (x: number, z: number) => {
    const c = clamp(x / CELL + (COLS - 1) / 2, 0, COLS - 1.01), r = clamp(z / CELL + (ROWS - 1) / 2, 0, ROWS - 1.01);
    const [ci, ri, cf, rf] = [Math.floor(c), Math.floor(r), c % 1, r % 1];
    const at = (i: number, j: number) => (map[(j * COLS + i) * 4] / 255) * TOP;
    return mix(mix(at(ci, ri), at(ci + 1, ri), cf), mix(at(ci, ri + 1), at(ci + 1, ri + 1), cf), rf);
  };
  /** Kilometres from the middle of the map, from latitude and longitude. */
  const place = (lat: number, lon: number): Spot => [(lon - AREA.centre.lon) * 111.32 * Math.cos((AREA.centre.lat * Math.PI) / 180), (AREA.centre.lat - lat) * 111.32];
  const PLACES: Record<Place, Spot> = {
    summit: place(-33.9592, 18.4075),
    roamwork: place(-33.9288, 18.424),
    school: place(-33.9312, 18.4403),
    signal: place(-33.9172, 18.4035),
    lion: place(-33.935, 18.389),
    devil: place(-33.9545, 18.4405),
  };

  /* ---- Programs and shapes ---- */
  const land = new Program(gl, shaders.landVertex, shaders.landFragment);
  const dots = new Program(gl, shaders.dotVertex, shaders.dotFragment);
  const sparks = new Program(gl, shaders.sparkVertex, shaders.sparkFragment);
  const disc = new Program(gl, shaders.discVertex, shaders.discFragment);
  const cube = new Program(gl, shaders.cubeVertex, shaders.cubeFragment);

  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, picture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  picture.close();

  const shape = (build: () => void) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    build();
    gl.bindVertexArray(null);
    return vao;
  };
  const empty = shape(() => {});
  let landCount = 0;
  const landShape = shape(() => {
    const [across, down] = [COLS / 2, ROWS / 2];
    const cells = new Float32Array(across * down * 2);
    const corners: number[] = [];
    for (let row = 0; row < down; row++) for (let col = 0; col < across; col++) {
      const i = row * across + col;
      cells.set([col * 2, row * 2], i * 2);
      if (col < across - 1 && row < down - 1) corners.push(i, i + 1, i + across, i + 1, i + across + 1, i + across);
    }
    layout(gl, cells, [2]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
    landCount = corners.length;
  });
  const STARS = 420;
  const stars = shape(() => {
    const points: number[] = [];
    for (let i = 0; i < STARS; i++) {
      const round = i * 2.39996, up = 0.02 + ((i * 0.7548) % 1) ** 1.6 * 0.9;
      points.push(Math.sin(round) * 42, up * 42, Math.cos(round) * 42, 0.55 + ((i * 0.5698) % 1) * 0.75, 0.98, 0.976, 0.96, 0.85);
    }
    layout(gl, new Float32Array(points), [4, 4]);
  });
  const MOST = 9000;
  const loose = new Float32Array(MOST * 8);
  let looseBuffer: WebGLBuffer | null = null;
  const looseShape = shape(() => { looseBuffer = layout(gl, loose, [4, 4], { usage: gl.DYNAMIC_DRAW }); });

  const box = (() => {
    const faces: number[] = [];
    for (let axis = 0; axis < 3; axis++) for (const side of [-0.5, 0.5]) for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]]) {
      const point = [0, 0, 0], normal = [0, 0, 0];
      point[axis] = side; point[(axis + 1) % 3] = u; point[(axis + 2) % 3] = v; normal[axis] = side * 2;
      faces.push(...point, ...normal);
    }
    return new Float32Array(faces);
  })();
  const models = Object.fromEntries(
    Object.entries(shapes).map(([name, { cubes }]) => [
      name,
      { count: cubes.length / 7, vao: shape(() => { layout(gl, box, [3, 3]); layout(gl, cubes, [4, 3], { first: 2, perInstance: true }); }) },
    ]),
  ) as Record<Thing, { count: number; vao: WebGLVertexArrayObject }>;

  /* ---- The three skies: coral dusk, ivory morning, ink night ---- */
  const [CORAL, IVORY, INK] = [hex("#d97757"), hex("#faf9f5"), hex("#141413")];
  const NIGHT = hex("#1a1917");
  const blend = (a: Vec3, b: Vec3, t: number) => each(a, (n, i) => mix(n, b[i], t));
  const SKIES: Record<Sky, Colours> = {
    coral: { page: CORAL, dot: blend(CORAL, INK, 0.66), warm: IVORY, pale: IVORY, night: 0, lamps: 0.85, sun: IVORY, stars: 0, edge: IVORY, edgeBy: 1.5 },
    day: { page: IVORY, dot: blend(IVORY, INK, 0.62), warm: CORAL, pale: IVORY, night: 0, lamps: 0, sun: CORAL, stars: 0, edge: IVORY, edgeBy: 0.9 },
    night: { page: NIGHT, dot: blend(NIGHT, IVORY, 0.5), warm: CORAL, pale: IVORY, night: 1, lamps: 1, sun: CORAL, stars: 1, edge: NIGHT, edgeBy: 0.9 },
  };
  const blendSky = (a: Colours, b: Colours, t: number) =>
    Object.fromEntries(
      (Object.keys(a) as (keyof Colours)[]).map((k) => {
        const [from, to] = [a[k], b[k]];
        return [k, typeof from === "number" ? mix(from, to as number, t) : blend(from, to as Vec3, t)];
      }),
    ) as unknown as Colours;

  /* ---- The stops on the walk ----
     across: kilometres over the width of the picture [phone, wide]; centre: where the
     target sits on the picture, from the bottom left [phone, wide]; up: how far above
     Clawd's feet the camera looks. */
  const STOPS: Stop[] = [
    { sky: "coral", at: "summit", size: 0.9, across: [4.7, 8.8], yaw: 0.0, pitch: 0.13, dist: 13, look: [-0.35, 0.75, 0.4], fit: [1.95, 0.2], centre: [[0.5, 0.21], [0.66, 0.29]] },
    { sky: "night", at: "roamwork", size: 1.0, prop: "cookie", across: [3.35, 6.4], yaw: 0.1, pitch: 0.17, dist: 9, fit: [1.85, 0.1], centre: [[0.37, 0.3], [0.68, 0.28]] },
    { sky: "day", at: "roamwork", size: 1.0, prop: "laptop", across: [3.4, 6.2], yaw: -0.42, pitch: 0.24, dist: 9, fit: [2.05, 0.1], centre: [[0.35, 0.3], [0.67, 0.3]] },
    { sky: "coral", at: "school", size: 1.0, prop: "board", across: [3.45, 6.4], yaw: 0.5, pitch: 0.17, dist: 9, fit: [1.85, 0.1], centre: [[0.35, 0.3], [0.68, 0.3]] },
    { sky: "night", at: "roamwork", size: 0.95, prop: "wand", across: [6.6, 9.2], yaw: 0.0, pitch: 0.36, dist: 12, look: [0.35, 0.2, -1.1], fit: [2.7, 0.7], centre: [[0.5, 0.36], [0.72, 0.36]] },
    { sky: "day", at: "roamwork", size: 1.0, prop: "mug", across: [3.4, 6.2], yaw: -0.3, pitch: 0.2, dist: 9, fit: [1.85, 0.1], centre: [[0.35, 0.3], [0.67, 0.3]] },
    { sky: "day", at: "roamwork", size: 1.0, prop: "mug", tables: true, across: [3.6, 6.4], yaw: 0.28, pitch: 0.12, dist: 9, centre: [[0.4, 0.03], [0.7, 0.26]] },
    { sky: "coral", at: "summit", size: 0.85, prop: "ring", across: [4.7, 7.6], yaw: -0.55, pitch: 0.36, dist: 11, look: [-0.2, 1.3, 1.2], fit: [1.5, 0.2], centre: [[0.5, 0.15], [0.7, 0.4]] },
    { sky: "day", at: "summit", size: 0.7, across: [5.2, 9.0], yaw: -0.35, pitch: 0.12, dist: 12, look: [-0.3, 0.6, 0.5], centre: [[0.5, -0.14], [0.74, 0.12]] },
    { sky: "night", at: "summit", size: 0.72, across: [5.2, 10.5], yaw: 0.0, pitch: 0.1, dist: 13, look: [-0.25, 0.5, 0.4], foot: true, centre: [[0.5, 0.27], [0.6, 0.16]] },
  ];

  /* ---- Size ---- */
  let width = 0, height = 0;
  let quality = Math.min(window.devicePixelRatio || 1, 2);
  // Side by side: a wide window, or a phone on its side. The stylesheet uses the same test.
  const beside = matchMedia("(min-width: 900px), (min-width: 640px) and (max-height: 480px)");
  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * quality));
    canvas.height = Math.max(1, Math.round(height * quality));
  }
  resize();

  /* ---- State ---- */
  const state = {
    want: 0, at: 0, paint: 0, // where the reader is, where the camera is, where the colours are
    turn: 0, turnSpeed: 0, held: false,
    jump: 0, jumpSpeed: 0,
    words: [0, 1e6, -1e3] as Vec3, wordsNow: null as Vec3 | null,
    room: 0, // under the coffee tables, in page pixels
    hidden: 0, hiddenNow: -1, // how much of the picture's foot is behind the browser's address bar, in page pixels
    bands: [] as Spot[], // for each chapter, the top of what stands below the scene and the foot of the words above it
    errand: null as { from: Spot; to: Spot; start: number; ms: number } | null, // where the agent sends Clawd, in the workshop chapter
    berries: [] as { name: Place; at: Spot; taken: number }[],
    show: false,
    onBang: () => {},
  };
  const born = performance.now();
  let last = born;
  let cam: Camera | null = null;

  function camera(at: number, w: number, h: number, wide: 0 | 1, extra: Partial<View> = {}): Camera {
    const i = clamp(Math.floor(at), 0, STOPS.length - 1), j = Math.min(i + 1, STOPS.length - 1);
    const t = smooth(at - i);
    // The picture is as tall as the screen with the browser's address bar away. While the bar
    // shows, its foot is out of sight, so places on the picture are counted from what is in view.
    const under = Math.max(0, state.hiddenNow);
    const inView = (y: number) => (under + y * (height - under)) / height;
    const of = (stop: Stop): View => {
      const [x, z] = PLACES[stop.at];
      const target: Vec3 = stop.look ?? [x + 0.12, heightAt(x, z), z];
      const view = { target, across: stop.across[wide], yaw: stop.yaw, pitch: stop.pitch, dist: stop.dist, centre: [stop.centre[wide][0], inView(stop.centre[wide][1])] as Spot };
      // On a phone the view fits between the words above it and whatever stands below.
      const [low, high] = state.bands[STOPS.indexOf(stop)] ?? [0, height];
      if (!wide && stop.fit) {
        const [above, below] = stop.fit;
        const kmPx = Math.min(width / view.across, Math.max(60, high - low) / (above + below));
        view.across = width / kmPx;
        view.centre[1] = Math.max((low + below * kmPx) / height, Math.min(view.centre[1], (high - above * kmPx) / height));
      }
      if (!wide && stop.foot) view.centre = [0.5, (low + 4) / height];
      // On a phone Clawd fits himself into the space under the coffee tables, or steps out of it.
      if (stop.tables && !wide) {
        view.across = clamp(width / Math.max(1, state.room * 0.66), 3.4, 6.5);
        view.centre = [0.34, state.room > 90 ? (under + 14) / height : inView(-0.4)];
      }
      return view;
    };
    const [a, b] = [of(STOPS[i]), of(STOPS[j])];
    const opening = still ? 1 : 1 - (1 - clamp((performance.now() - born) / 2800, 0, 1)) ** 3;
    const arc = Math.sin(t * Math.PI); // the camera lifts a little between stops
    const v: View = {
      target: blend(a.target, b.target, t),
      across: mix(a.across, b.across, t) * (1 + arc * 0.25),
      yaw: mix(a.yaw, b.yaw, t) + state.turn + (still ? 0 : Math.sin(performance.now() / 9000) * 0.04) - (1 - opening) * 0.7,
      pitch: clamp(mix(a.pitch, b.pitch, t) + arc * 0.16 + (1 - opening) * 0.8, 0.03, 1.3),
      dist: mix(a.dist, b.dist, t),
      centre: [mix(a.centre[0], b.centre[0], t), mix(a.centre[1], b.centre[1], t)],
      ...extra,
    };
    const [cy, sy, cp, sp] = [Math.cos(v.yaw), Math.sin(v.yaw), Math.cos(v.pitch), Math.sin(v.pitch)];
    const right: Vec3 = [-cy, 0, -sy], forward: Vec3 = [-sy * cp, -sp, cy * cp], up: Vec3 = [-sy * sp, cp, cy * sp];
    const kmPx = Math.min(w / v.across, (h * 1.15) / v.across);
    return { right, up, forward, eye: each(v.target, (n, k) => n - forward[k] * v.dist), focal: kmPx * v.dist, dist: v.dist, kmPx, centre: [v.centre[0] * w, v.centre[1] * h], w, h, opening };
  }
  const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function toScreen(c: Camera, p: Vec3): Spot {
    const d = each(p, (n, i) => n - c.eye[i]);
    const z = dot3(c.forward, d);
    return [c.centre[0] + (c.focal * dot3(c.right, d)) / z, c.centre[1] + (c.focal * dot3(c.up, d)) / z];
  }
  function fromScreen(c: Camera, x: number, y: number, depth: number): Vec3 {
    const [a, b] = [((x - c.centre[0]) / c.focal) * depth, ((y - c.centre[1]) / c.focal) * depth];
    return each(c.eye, (e, i) => e + c.forward[i] * depth + c.right[i] * a + c.up[i] * b);
  }
  function aim(p: Program, c: Camera, dpr: number, words: Vec3) {
    p.use();
    gl.uniform3fv(p.at("uEye"), c.eye);
    gl.uniformMatrix3fv(p.at("uView"), false, [...c.right, ...c.up, ...c.forward]);
    gl.uniform4f(p.at("uLens"), c.focal, c.w, c.h, dpr);
    gl.uniform2fv(p.at("uCentre"), c.centre);
    gl.uniform3f(p.at("uWords"), words[0], words[1], words[2]);
  }

  /* ---- Cubes ---- */
  const turnBy = (yaw: number, roll = 0, pitch = 0) => {
    const [cy, sy, cz, sz, cx, sx] = [Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];
    // Ry * Rx * Rz, columns first
    return [
      cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz,
      -cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz,
      sy * cx, -sx, cy * cx,
    ];
  };
  const spin = (m: number[], [x, y, z]: Vec3) => [0, 1, 2].map((i) => m[i] * x + m[i + 3] * y + m[i + 6] * z) as Vec3;
  function drawModel(c: Camera, dpr: number, words: Vec3, sky: Colours, name: Thing, at: Vec3, turned: number[], unit: number, { step = 0, tall = 1 } = {}) {
    const { count, vao } = models[name];
    aim(cube, c, dpr, words);
    gl.bindVertexArray(vao);
    gl.uniform3fv(cube.at("uPlace"), at);
    gl.uniformMatrix3fv(cube.at("uTurn"), false, turned);
    gl.uniform3f(cube.at("uScale"), unit / Math.sqrt(tall), unit * tall, unit / Math.sqrt(tall));
    gl.uniform1f(cube.at("uStep"), step);
    gl.uniform1f(cube.at("uGrowBy"), sky.edgeBy);
    gl.uniform1f(cube.at("uBack"), 0.35 * unit * 16);
    gl.uniform4f(cube.at("uFlat"), ...sky.edge, 1);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
    gl.uniform1f(cube.at("uGrowBy"), 0);
    gl.uniform1f(cube.at("uBack"), 0);
    gl.uniform4f(cube.at("uFlat"), 0, 0, 0, 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
  }

  /** Where Clawd is, how he faces and what he holds, when the camera is at `at`. */
  function pose(at: number, now: number): Pose {
    const i = clamp(Math.floor(at), 0, STOPS.length - 1), j = Math.min(i + 1, STOPS.length - 1);
    const f = at - i, t = smooth((f - 0.12) / 0.76);
    const [a, b] = [STOPS[i], STOPS[j]];
    const [p, q] = [PLACES[a.at], PLACES[b.at]];
    const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const xz = [mix(p[0], q[0], t), mix(p[1], q[1], t)];
    const lift = Math.sin(t * Math.PI) * (0.5 + far * 0.35);
    const out: Pose = {
      at: [xz[0], mix(heightAt(...p), heightAt(...q), t) + lift, xz[1]],
      size: mix(a.size, b.size, t), face: null, moving: t > 0.01 && t < 0.99, near: f < 0.5 ? i : j, hold: 1 - smooth((0.5 - Math.abs(f - 0.5)) / 0.34),
    };
    if (out.moving && far > 0.2) out.face = Math.atan2(q[0] - p[0], q[1] - p[1]);
    if (out.near === 4 && state.errand && !out.moving) {
      const e = state.errand, u = smooth((now - e.start) / e.ms);
      const d = Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1]);
      const x = mix(e.from[0], e.to[0], u), z = mix(e.from[1], e.to[1], u);
      out.at = [x, mix(heightAt(...e.from), heightAt(...e.to), u) + Math.sin(u * Math.PI) * (0.35 + d * 0.22), z];
      if (u > 0.01 && u < 0.99) { out.moving = true; out.face = Math.atan2(e.to[0] - e.from[0], e.to[1] - e.from[1]); }
    }
    return out;
  }

  /* ---- Sparks and fireworks ---- */
  const bursts: (Burst | Rocket)[] = [];
  const GOLD = hex("#f5b764"), RED = hex("#df5d61"), LEAF = hex("#e69377");
  const DIGITS: Record<string, string[]> = { 2: ["###", "..#", "###", "#..", "###"], 0: ["###", "#.#", "#.#", "#.#", "###"], 7: ["###", "..#", "..#", ".#.", ".#."] };
  function writing(text: string, high: number) {
    const out: Spot[] = [];
    const px = high / 5;
    [...text].forEach((ch, n) => DIGITS[ch].forEach((row, y) => [...row].forEach((on, x) => {
      if (on === "#") for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) out.push([(n * 4 + x + dx - (text.length * 4 - 1) / 2) * px, (2.5 - y - dy) * px]);
    })));
    return out.map(([x, y]) => ({ x, y, ink: x < 0 ? IVORY : GOLD }));
  }
  function creature(high: number) {
    const px = high / 16;
    return clawdArt.flatMap((row, y) => [...row].flatMap((ch, x) => (ch === "." ? [] : [{ x: (x - 11.5) * px, y: (8 - y) * px, ink: ch === "k" ? IVORY : LEAF }])));
  }
  /** A burst: every spark flies out from the middle to its own place, slows, and falls. */
  function burst(c: Camera, middle: Vec3, kind: Kind, reach: number, now: number, inks: Vec3[]) {
    let bits: Spark[] = [];
    if (kind === "2027" || kind === "clawd") {
      bits = (kind === "2027" ? writing("2027", reach) : creature(reach)).map(({ x, y, ink }) => ({ to: each(c.right, (r, i) => r * x + c.up[i] * y), ink, life: rand(3.0, 3.8), size: 1.5 }));
    } else {
      const n = kind === "pop" ? 26 : 150;
      const ring = kind === "ring", tilt = rand(-0.7, 0.7);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        const k = reach * (kind === "pop" ? rand(0.4, 1) : i % 3 === 0 ? 0.55 : rand(0.94, 1));
        const d: Vec3 = ring ? [Math.cos(a), Math.sin(a) * 0.55 + Math.cos(a) * tilt * 0.6, Math.sin(a) * 0.8] : [Math.cos(a) * r, y, Math.sin(a) * r];
        bits.push({ to: each(d, (v) => v * k), ink: inks[i % 3 === 0 ? 1 : 0], life: kind === "pop" ? rand(0.6, 1.1) : rand(1.7, 2.6), size: kind === "pop" ? 2 : rand(1.1, 1.9) });
      }
    }
    bursts.push({ middle, bits, start: now, kind, gravity: kind === "pop" ? 0.5 : kind === "2027" || kind === "clawd" ? 0.045 : 0.2 });
  }
  function rocket(to: Vec3, kind: Kind, reach: number, now: number, inks: Vec3[]) {
    bursts.push({ from: [to[0] + rand(-0.3, 0.3), 0.1, to[2] - 1.2], to, start: now, ms: 1050, then: { kind, reach, inks } });
  }
  function fillSparks(c: Camera, now: number, steam: Dot[]) {
    let n = 0;
    const put = (...[p, size, ink, a]: Dot) => {
      if (n >= MOST || a <= 0.01) return;
      loose.set([p[0], p[1], p[2], size, ink[0], ink[1], ink[2], a], n * 8);
      n++;
    };
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      if ("then" in b) {
        const t = (now - b.start) / b.ms;
        if (t >= 1) {
          bursts.splice(i, 1);
          burst(c, b.to, b.then.kind, b.then.reach, now, b.then.inks);
          state.onBang();
          continue;
        }
        for (let k = 0; k < 14; k++) {
          const u = Math.max(0, t - k * 0.012), e = 1 - (1 - u) ** 2;
          put(each(b.from, (v, m) => mix(v, b.to[m], e)), 1.7 * (1 - k / 15), GOLD, (1 - k / 14) * 0.9);
        }
        continue;
      }
      let alive = false;
      const t = (now - b.start) / 1000;
      const trail = b.kind === "pop" || b.kind === "2027" || b.kind === "clawd" ? 1 : 4;
      for (const s of b.bits) {
        const left = 1 - t / s.life;
        if (left <= 0) continue;
        alive = true;
        for (let k = 0; k < trail; k++) {
          const u = Math.max(0, t - k * 0.045), e = 1 - Math.exp(-3.4 * u);
          const fade = Math.min(1, left * 2.4) * (1 - k / (trail + 0.5)) * (left < 0.45 && b.kind !== "pop" ? 0.55 + 0.45 * Math.sin(now * 0.03 + s.life * 90) : 1);
          put([b.middle[0] + s.to[0] * e, b.middle[1] + s.to[1] * e - b.gravity * u * u, b.middle[2] + s.to[2] * e], s.size * (1 - k * 0.16) * (b.kind === "pop" ? left : 1), s.ink, fade);
        }
      }
      if (!alive) bursts.splice(i, 1);
    }
    for (const s of steam) put(...s);
    return n;
  }

  /* ---- One picture ---- */
  function draw(c: Camera, sky: Colours, who: Pose, now: number, words: Vec3, dpr: number, { snapshot = false } = {}) {
    const time = still && !snapshot ? 0 : (now - born) / 1000;
    const clock = still ? 0 : now; // for anything that turns or sways
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
    gl.viewport(0, 0, c.w, c.h);
    gl.clearColor(...sky.page, 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // The sky
    gl.depthMask(false);
    if (sky.stars > 0.02) {
      aim(sparks, c, dpr, words);
      gl.bindVertexArray(stars);
      gl.uniform1f(sparks.at("uTime"), time); gl.uniform1f(sparks.at("uTwinkle"), 1); gl.uniform1f(sparks.at("uMask"), 1);
      gl.drawArrays(gl.POINTS, 0, Math.round(STARS * sky.stars));
    }
    aim(disc, c, dpr, words);
    gl.bindVertexArray(empty);
    const sunUp = (1 - sky.night) * c.opening;
    if (sunUp > 0.02) {
      gl.uniform4f(disc.at("uDisc"), -2.5, mix(-1.4, 1.15, sunUp), 9, 0.5);
      gl.uniform1f(disc.at("uReach"), 2.3); gl.uniform1f(disc.at("uMoon"), 0); gl.uniform1f(disc.at("uPitch"), 6 * dpr);
      gl.uniform1f(disc.at("uPulse"), 1 + 0.06 * Math.sin(time * 1.2));
      gl.uniform4f(disc.at("uColour"), ...sky.sun, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (sky.night > 0.02) {
      gl.uniform4f(disc.at("uDisc"), snapshot ? 3.2 : -3.9, snapshot ? 2.7 : mix(0.3, 4.3, sky.night), 12, 0.38);
      gl.uniform1f(disc.at("uReach"), 1.2); gl.uniform1f(disc.at("uMoon"), 1);
      gl.uniform4f(disc.at("uColour"), ...IVORY, sky.night);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthMask(true);

    // The land
    const grow = still || snapshot ? 1 : clamp((now - born) / 2400, 0, 1);
    const ground = (p: Program) => {
      aim(p, c, dpr, words);
      gl.uniform4f(p.at("uArea"), COLS, ROWS, CELL, TOP);
      gl.uniform1f(p.at("uGrow"), grow); gl.uniform1f(p.at("uTime"), time);
    };
    ground(land);
    gl.bindVertexArray(landShape);
    gl.uniform4f(land.at("uColour"), ...sky.dot, 1);
    gl.uniform1f(land.at("uFadeLow"), 0.35);
    for (const side of [-1, 1]) {
      gl.uniform3f(land.at("uNudge"), side * 0.8 * dpr, 1.3 * dpr, 0.4);
      gl.drawElements(gl.TRIANGLES, landCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.uniform4f(land.at("uColour"), ...sky.page, 1);
    gl.uniform1f(land.at("uFadeLow"), 0);
    gl.uniform3f(land.at("uNudge"), 0, 0, 0);
    gl.drawElements(gl.TRIANGLES, landCount, gl.UNSIGNED_SHORT, 0);

    ground(dots);
    gl.bindVertexArray(empty);
    const stride = c.kmPx * CELL < 3.4 * dpr ? 2 : 1;
    const grid = [Math.floor((COLS + 120) / stride), Math.floor((ROWS + 60) / stride)];
    gl.uniform4i(dots.at("uGrid"), grid[0], grid[1], -70, -60);
    gl.uniform1f(dots.at("uStride"), stride);
    const sun = [mix(-0.8, 0.75, sky.night) + Math.sin(time * 0.1) * 0.2, mix(0.42, 0.34, sky.night), mix(0.36, -0.42, sky.night)];
    const long = Math.hypot(...sun);
    gl.uniform3f(dots.at("uLight"), sun[0] / long, sun[1] / long, sun[2] / long);
    gl.uniform1f(dots.at("uNight"), sky.night); gl.uniform1f(dots.at("uLamps"), sky.lamps);
    gl.uniform3f(dots.at("uDot"), ...sky.dot); gl.uniform3f(dots.at("uWarm"), ...sky.warm); gl.uniform3f(dots.at("uPale"), ...sky.pale);
    gl.uniform1i(dots.at("uExtra"), 0);
    gl.drawArrays(gl.POINTS, 0, grid[0] * grid[1]);
    const cliffs = [150 / stride, 140 / stride];
    gl.uniform1i(dots.at("uExtra"), 1);
    gl.uniform4i(dots.at("uGrid"), cliffs[0], cliffs[1], 70, 60);
    gl.drawArraysInstanced(gl.POINTS, 0, cliffs[0] * cliffs[1], 5);

    // Clawd and what he carries
    const steam: Dot[] = [];
    const facing = Math.atan2(-c.forward[0], -c.forward[2]);
    const unit = (who.size / 16) * grow;
    const breathe = still ? 1 : 1 + Math.sin(now / 520) * 0.018;
    const at: Vec3 = [who.at[0], who.at[1] + state.jump, who.at[2]];
    const stretch = breathe * (1 + clamp(state.jumpSpeed * 0.06, -0.12, 0.16));
    const lean = who.face === null ? facing + (still ? 0 : Math.sin(now / 1700) * 0.16) : who.face;
    const step = who.moving ? now / 60 : 0;
    drawModel(c, dpr, words, sky, "clawd", at, turnBy(lean), unit, { step, tall: stretch });

    const prop = STOPS[who.near].prop;
    const show = snapshot ? 1 : who.hold * grow;
    const side = turnBy(facing);
    if (prop && prop !== "ring" && show > 0.02) {
      const bob = still ? 0 : Math.sin(now / 700) * 0.6;
      const by = (x: number, y: number, z: number) => { const o = spin(side, [x * unit, y * unit, z * unit]); return each(at, (n, i) => n + o[i]); };
      const u = unit * show;
      if (prop === "cookie") drawModel(c, dpr, words, sky, "cookie", by(17, 4 + bob, 4), turnBy(facing + Math.sin(clock / 900) * 0.7, 0.12), u * 0.85);
      if (prop === "laptop") drawModel(c, dpr, words, sky, "laptop", by(20, 1 + bob * 0.4, 2), turnBy(facing - 0.5), u * 1.05);
      if (prop === "board") {
        const m = turnBy(facing - 0.25 + Math.sin(clock / 1300) * 0.15);
        const place = by(20, 2 + bob, 3);
        drawModel(c, dpr, words, sky, "board", place, m, u * 1.05);
        const beat = (now / 1000) % 2.4;
        const open = still ? 0.45 : beat < 0.12 ? 0.5 * (1 - beat / 0.12) : 0.5 * smooth((beat - 0.7) / 0.8);
        const hinge = spin(m, [-6.5 * u * 1.05, 9.2 * u * 1.05, 0]);
        const [cy, sy] = [m[0], m[2]];
        const yaw = Math.atan2(-sy, cy);
        drawModel(c, dpr, words, sky, "stick", each(place, (n, i) => n + hinge[i]), turnBy(yaw, open), u * 1.05);
      }
      if (prop === "wand") {
        const wave = still ? 0.2 : Math.sin(now / 420) * 0.35;
        drawModel(c, dpr, words, sky, "wand", by(14, 5, 3), turnBy(facing, wave - 0.25), u * 0.8);
        if (!still) for (let k = 0; k < 16; k++) {
          const life = (now / 1400 + k * 0.137) % 1, a = k * 2.4;
          const p = by(17 + Math.cos(a) * (2 + life * 7) - wave * 8, 14 + Math.sin(a) * (2 + life * 6) - life * 3, 4);
          steam.push([p, 1.6 * (1 - life) + 0.5, k % 2 ? GOLD : IVORY, (1 - life) * show]);
        }
      }
      if (prop === "mug") {
        drawModel(c, dpr, words, sky, "mug", by(18, 1, 3), turnBy(facing - 0.4 + (still ? 0 : Math.sin(now / 1500) * 0.3)), u);
        if (!still) for (let k = 0; k < 14; k++) {
          const life = (now / 2600 + k / 14) % 1;
          steam.push([by(18 + Math.sin(life * 7 + (k % 2) * 3) * 1.4, 10 + life * 11, 3), 1.5, sky.dot, Math.sin(life * Math.PI) * 0.8 * show]);
        }
      }
    }
    if (prop === "ring" && show > 0.02 && !snapshot) {
      (["cookie", "laptop", "board", "wand", "mug"] as const).forEach((name, k) => {
        const a = clock / 2600 + (k / 5) * Math.PI * 2;
        const r = who.size * 1.75;
        const p: Vec3 = [at[0] + Math.sin(a) * r, at[1] + who.size * (0.42 + 0.1 * Math.sin(clock / 600 + k)), at[2] + Math.cos(a) * r];
        drawModel(c, dpr, words, sky, name, p, turnBy(facing + Math.sin(clock / 900 + k) * 0.5), (who.size * 0.52 * show) / shapes[name].tall);
      });
    }
    if (state.berries.length && !snapshot) {
      const fade = clamp(1.4 - Math.abs(state.at - 4) * 2.4, 0, 1);
      for (const b of state.berries) {
        const h = 0.5 * fade * (b.taken ? Math.max(0, 1 - (now - b.taken) / 250) : 1);
        if (h > 0.01) drawModel(c, dpr, words, sky, "berry", [b.at[0], heightAt(...b.at) + 0.08 + (still ? 0 : Math.sin(now / 500 + b.at[0]) * 0.05), b.at[1]], turnBy(facing + clock / 900), h / 14);
      }
    }

    // Loose dots last
    const count = fillSparks(c, now, steam);
    if (count) {
      aim(sparks, c, dpr, words);
      gl.bindVertexArray(looseShape);
      gl.bindBuffer(gl.ARRAY_BUFFER, looseBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, loose.subarray(0, count * 8));
      gl.uniform1f(sparks.at("uTwinkle"), 0); gl.uniform1f(sparks.at("uMask"), 0); gl.uniform1f(sparks.at("uTime"), time);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }

  /* ---- The show at the end ---- */
  let nextRocket = 0, shots = 0;
  function show(c: Camera, now: number) {
    // Rockets are aimed at a place on the picture, so they wait until the camera stands still.
    if (still || now < nextRocket || state.at < STOPS.length - 1.03) return;
    const wide = beside.matches;
    let special = shots % 7 === 0 ? ("2027" as const) : shots % 7 === 4 ? ("clawd" as const) : null;
    const low = c.centre[1] / c.h + (wide ? 0.32 : (1.5 * c.kmPx) / c.h), high = wide ? 0.82 : (state.words[1] - 30) / height;
    let y = special ? mix(low, high, 0.55) : rand(low, high - (wide ? 0 : 0.07));
    if (special && !wide) {
      // Dots that write something stay clear of the words above and of Clawd below. On a short phone there is no room for them.
      const half = (0.1 * c.w) / c.h, [roof, floor] = [(state.words[1] - 14) / height - half, (c.centre[1] + 0.8 * c.kmPx) / c.h + half];
      if (roof < floor) special = null;
      y = special ? clamp(y, floor, roof) : rand(low, Math.max(low, high - 0.07));
    }
    const x = special ? (wide ? 0.64 : 0.45) : wide ? rand(0.42, 0.94) : rand(0.14, 0.86);
    const to = fromScreen(c, x * c.w, y * c.h, c.dist + 1.5);
    const reach = special ? (c.w / c.kmPx) * (wide ? 0.11 : 0.2) : rand(0.55, 0.95) * Math.min(1.25, c.w / c.kmPx / 5);
    const inks = [[IVORY, GOLD], [LEAF, IVORY], [GOLD, RED], [RED, IVORY]][shots % 4];
    rocket(to, special || (shots % 5 === 2 ? "ring" : "ball"), reach, now, inks);
    nextRocket = now + (special ? 1500 : rand(520, 1050));
    shots++;
  }

  /* ---- Every frame ---- */
  const pace = { frames: 0, spent: 0, slow: 0, stuck: 0 };
  const giveUp = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  const RESTING_FPS = 30;
  let stirred = 0; // until when to draw every frame, because something was just touched or changed
  let stale = true; // the picture has not caught up with that yet
  const stir = () => { stirred = performance.now() + 500; stale = true; };
  /** Is anything moving that would look rough at the resting speed? */
  const busy = (now: number) =>
    now < stirred || now - born < 3200 || state.held || bursts.length > 0 || state.jump > 0 || state.jumpSpeed > 0 ||
    Math.abs(state.want - state.at) > 0.002 || Math.abs(Math.sin(state.turn / 2)) > 0.001 || Math.abs(state.turnSpeed) > 0.01 ||
    (state.errand !== null && now - state.errand.start < state.errand.ms);
  /** Draws the next picture and gives the colour of its sky. Gives nothing when it can rest. */
  function frame(now: number): Vec3 | null {
    let gap = now - last;
    if (still && !stale) return null;
    if (!still && !busy(now) && gap < 1000 / RESTING_FPS - 4) return null;
    if (still && gap > 100) gap = 1000 / 60; // back from a rest, which says nothing about speed
    const dt = Math.min(gap, 60) / 1000;
    last = now;
    if (now >= stirred) stale = false;
    // One very long gap is the page loading or a visit to another tab. Many in a row is a device that cannot do this.
    pace.stuck = gap < 250 ? 0 : pace.stuck + 1;
    if (pace.stuck > 5 && !force) { giveUp(); return null; }
    if (gap < 250) { pace.frames++; pace.spent += gap; }
    if (pace.frames === 60) {
      // Phones on low power run at 30 frames a second however fast they are, so only step down below that.
      const each = pace.spent / 60, least = each > 65 ? 1 : 1.5;
      pace.frames = pace.spent = 0;
      if (each > 42 && quality > least && !force) { quality = Math.max(least, quality - 0.5); resize(); }
      else pace.slow = each > 48 && !force ? pace.slow + 1 : 0;
      // Too slow even so: hand the graphics back, and the flat pages take over.
      if (pace.slow === 2) { giveUp(); return null; }
    }
    const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-rate * dt));
    // On a long leap the camera cuts through the stops between.
    state.at += (state.want - state.at) * ease(Math.abs(state.want - state.at) > 1.5 ? 5 : 3.2);
    state.paint += (state.want - state.paint) * ease(9);
    if (!state.held) {
      state.turn += state.turnSpeed * dt;
      state.turnSpeed *= Math.exp(-2.6 * dt);
      state.turn += (Math.round(state.turn / (Math.PI * 2)) * Math.PI * 2 - state.turn) * ease(0.7);
    }
    state.jumpSpeed -= 9 * dt;
    state.jump += state.jumpSpeed * dt;
    if (state.jump <= 0) { state.jump = 0; state.jumpSpeed = 0; }
    state.wordsNow = state.wordsNow ? blend(state.wordsNow, state.words, ease(6)) : state.words;
    state.hiddenNow = state.hiddenNow < 0 ? state.hidden : mix(state.hiddenNow, state.hidden, ease(6));

    const wide = beside.matches ? 1 : 0;
    cam = camera(state.at, canvas.width, canvas.height, wide);
    const i = clamp(Math.floor(state.paint), 0, STOPS.length - 1), j = Math.min(i + 1, STOPS.length - 1);
    const sky = blendSky(SKIES[STOPS[i].sky], SKIES[STOPS[j].sky], smooth((state.paint - i - 0.32) / 0.36));
    if (state.show) show(cam, now);
    draw(cam, sky, pose(state.at, now), now, each(state.wordsNow, (n) => n * quality), quality);
    return sky.page;
  }

  return {
    frame, state,
    resize() { resize(); stir(); },
    go(at: number) { state.want = still ? Math.round(at) : at; stir(); },
    /** Where the words are, in page pixels from the bottom left, and the room left under the coffee tables. */
    words(right: number, bottom: number, foot = -1e3) { state.words = [right, bottom, foot]; stir(); },
    showing(on: boolean) { stir(); if (on && !state.show) nextRocket = performance.now() + 500; state.show = on; },
    turn(dx: number) { stir(); state.turn -= dx * 0.006; state.turnSpeed = still ? 0 : clamp(-dx * 0.36, -2.5, 2.5); },
    hold(on: boolean) { stir(); state.held = on; if (on) state.turnSpeed = 0; },
    jump() { if (!still && state.jump < 0.02) state.jumpSpeed = 3.1; },
    /** A tap, in page pixels from the top left. */
    tap(x: number, y: number): "" | "rocket" | "clawd" | "pop" {
      if (!cam || still) return "";
      const [px, py] = [x * quality, canvas.height - y * quality];
      const now = performance.now();
      if (state.show && state.at > STOPS.length - 1.5) {
        rocket(fromScreen(cam, px, py, cam.dist + 1.5), (["ball", "ring", "ball", "clawd"] as const)[shots % 4], 0.8, now, [[GOLD, IVORY], [RED, GOLD], [IVORY, LEAF]][shots++ % 3]);
        return "rocket";
      }
      const who = pose(state.at, now);
      const s = toScreen(cam, [who.at[0], who.at[1] + who.size / 2, who.at[2]]);
      if (Math.hypot(s[0] - px, s[1] - py) < who.size * cam.kmPx * 1.1) { state.jumpSpeed = 3.1; return "clawd"; }
      const night = SKIES[STOPS[Math.round(state.at)].sky];
      burst(cam, fromScreen(cam, px, py, cam.dist - 1), "pop", 0.32, now, [night.night ? GOLD : night.sun, night.night ? IVORY : INK]);
      return "pop";
    },
    /** Sends Clawd from one named place to another; berries wait at the places given. */
    errand(from: Place, to: Place, ms: number) { stir(); state.errand = { from: PLACES[from], to: PLACES[to], start: performance.now(), ms: still ? 1 : ms }; },
    berries(names: Place[]) { stir(); state.berries = names.map((name) => ({ name, at: PLACES[name], taken: 0 })); },
    take(name: Place) { stir(); const b = state.berries.find((x) => x.name === name && !x.taken); if (b) b.taken = performance.now(); },
    distance: (a: Place, b: Place) => Math.hypot(PLACES[a][0] - PLACES[b][0], PLACES[a][1] - PLACES[b][1]),
    /** Draws one still picture at an exact size, for the card. */
    snapshot(w: number, h: number, sky: Sky) {
      const [cw, ch] = [canvas.width, canvas.height];
      canvas.width = w; canvas.height = h;
      const turned = state.turn; state.turn = 0;
      const c = camera(0, w, h, 0, { target: [-0.25, 0.75, 0.4], across: 5.0, yaw: 0.02, pitch: 0.13, dist: 13, centre: [0.5, 0.135] });
      c.opening = 1;
      const kept = { jump: state.jump, bursts: bursts.splice(0) };
      state.jump = 0;
      const who: Pose = { at: [PLACES.summit[0], heightAt(...PLACES.summit), PLACES.summit[1]], size: 0.74, face: null, moving: false, near: 0, hold: 0 };
      draw(c, SKIES[sky], who, performance.now(), [0, h * 2, -h], w / 400, { snapshot: true });
      const copy = Object.assign(document.createElement("canvas"), { width: w, height: h });
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      state.jump = kept.jump; bursts.push(...kept.bursts); state.turn = turned;
      canvas.width = cw; canvas.height = ch;
      stir(); // that wiped the picture on the page
      return copy;
    },
  };
}
