// Draws the 3D hero: the real shape of Table Mountain, Lion's Head, Signal Hill
// and Devil's Peak seen from across Table Bay, with every point of the survey
// as one dot. Plain WebGL 2, no library.
//
// Distances are kilometres: x east, y up, z south. We look south from the bay,
// as from Blouberg beach, so west is on the right.
import { AREA } from "./area.mjs";
import { Program, clamp, ease, layout, mix, turn, type Rgba } from "./gl";
import * as shaders from "./shaders";
import { berryCubes, clawdCubes } from "./cubes";
import type { PixelArt } from "../../voxels";
import mapUrl from "../../assets/terrain/cape-town.png?url";

/** Heights are drawn taller than life, as every postcard does. */
const TALLER = 1.5;
const CELL = AREA.cell / 1000;
const TOP = (AREA.top / 1000) * TALLER;
const DISTANCE = 17;
/** How far down the camera looks, in radians. */
const PITCH = 0.12;
/** Sea dots carry on this many points past the map. */
const PAD = { west: 70, east: 50, north: 60, south: 0 };
/** How far up the view the top of Table Mountain is, with the camera at rest and looking at the shore. */
const SUMMIT_SLOPE = (() => {
  const [sin, cos] = [Math.sin(PITCH), Math.cos(PITCH)];
  const back = 1.1;
  return (TOP * cos + back * sin) / (back * cos - TOP * sin + DISTANCE);
})();
/** The part of the map with steep ground, in points. */
const CLIFFS = { firstColumn: 70, columns: 150, firstRow: 60, rows: 140 };
/** Frames a second when nobody is touching the scene, to save battery. */
const RESTING_FPS = 30;

/** A place on the map, from latitude, longitude and height in metres. */
function place(lat: number, lon: number, metres: number): [number, number, number] {
  const perDegree = 111.32;
  return [
    (lon - AREA.centre.lon) * perDegree * Math.cos((AREA.centre.lat * Math.PI) / 180),
    (metres / 1000) * TALLER,
    -(lat - AREA.centre.lat) * perDegree,
  ];
}
// The cableway's two stations.
const LOWER_STATION = place(-33.9487, 18.4031, 330);
const UPPER_STATION = place(-33.9571, 18.4033, 1080);

const CLOUD_BLOCKS = [
  [20, 30, 164, 14],
  [54, 18, 100, 12],
  [84, 8, 44, 10],
];
/** x in kilometres, how high in the open sky (0 the lowest, 1 the top), and kilometres a second. */
const CLOUDS = [
  { x: -6.4, up: 0.32, size: 0.0085, speed: 0.03 },
  { x: -3.4, up: 0.85, size: 0.0065, speed: 0.022 },
  { x: 1, up: 0.55, size: 0.0075, speed: 0.026 },
  { x: 5.5, up: 0.1, size: 0.0065, speed: 0.024 },
] as const;
const CLOUD_DEPTH = 4;
const SKY_DEPTH = 9;

/** After this many seconds everything that moves is back where it began. */
export const LOOP = 20 * Math.PI;

/**
 * An exact view, for drawing the wallpapers and Zoom backgrounds
 * (scripts/studio/). The page itself never uses this. Places on the picture
 * are fractions of it, from the bottom left.
 */
export interface Shot {
  /** Seconds into the loop. */
  time: number;
  yaw: number;
  /** How far down the camera looks: 0 is level, 1.57 straight down. */
  pitch: number;
  /** Kilometres of land across the picture, and the place that sits at `centre`. */
  across: number;
  target: [number, number, number];
  centre: [number, number];
  /** 0 is day and 1 is night. */
  night: number;
  /** Pixels for each pixel of the page's own drawing: how thick lines are. */
  scale: number;
  /** Where the sun and the moon are, and how big (in pixels before `scale`). */
  sun?: [number, number, number];
  moon?: [number, number, number];
  clouds?: [number, number][];
  birds?: [number, number];
  beach?: boolean;
}

/** Where the page's words are, in pixels from the top left of the canvas. */
export interface Words {
  titleRight: number;
  rowTop: number;
  rowBottom: number;
}

export interface Actor {
  /** Pixels from the left of the canvas, and up from the bottom. */
  x: number;
  y: number;
  /** Height in pixels. */
  size: number;
  yaw: number;
  roll?: number;
  /** Below 1 is squashed, above 1 stretched. */
  stretch?: number;
  /** How far through a stride Clawd is. */
  step?: number;
}

export interface Cast {
  clawd: Actor;
  berries: Actor[];
}

export interface WorldOptions {
  canvas: HTMLCanvasElement;
  clawd: PixelArt;
  berry: PixelArt;
  /** Reduced motion: the picture holds still. */
  still: boolean;
  /** Draw even on a computer without a graphics chip. Used by the tests. */
  force?: boolean;
}

async function loadMap(): Promise<ImageBitmap> {
  const response = await fetch(mapUrl);
  if (!response.ok) throw new Error(`the height map answered ${response.status}`);
  // The numbers in the picture are heights, so the browser must not adjust its colours.
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

export async function createWorld(options: WorldOptions) {
  const { canvas, still } = options;
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "low-power",
    // Without a graphics chip this would be slow, so those visitors keep the drawing.
    failIfMajorPerformanceCaveat: !options.force,
  });
  if (!gl) return null;

  const map = await loadMap();
  const land = new Program(gl, shaders.landVertex, shaders.landFragment);
  const dots = new Program(gl, shaders.dotVertex, shaders.dotFragment);
  const specks = new Program(gl, shaders.speckVertex, shaders.dotFragment);
  const disc = new Program(gl, shaders.discVertex, shaders.discFragment);
  const ink = new Program(gl, shaders.inkVertex, shaders.inkFragment);
  const beach = new Program(gl, shaders.beachVertex, shaders.beachFragment);
  const cube = new Program(gl, shaders.cubeVertex, shaders.cubeFragment);

  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  map.close();

  /* ---- Shapes ---- */

  const shape = (build: () => void) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    build();
    gl.bindVertexArray(null);
    return vao;
  };

  const empty = shape(() => {});

  // The land's surface, at half the map's detail.
  let landCount = 0;
  const landShape = shape(() => {
    const [across, down] = [AREA.columns / 2, AREA.rows / 2];
    const cells = new Float32Array(across * down * 2);
    const corners: number[] = [];
    for (let row = 0; row < down; row++) {
      for (let col = 0; col < across; col++) {
        const i = row * across + col;
        cells.set([col * 2, row * 2], i * 2);
        if (col < across - 1 && row < down - 1) corners.push(i, i + 1, i + across, i + 1, i + across + 1, i + across);
      }
    }
    layout(gl, cells, [2]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
    landCount = corners.length;
  });

  const clouds = CLOUDS.map((cloud) => {
    const points: number[] = [];
    for (const [x, y, w, h] of CLOUD_BLOCKS) {
      for (let i = 0; i < w; i += 5) {
        for (let j = 0; j < h; j += 5) {
          points.push((102 - (x + i)) * cloud.size, (30 - (y + j)) * cloud.size, 0, cloud.size * 1.5);
        }
      }
    }
    return { ...cloud, count: points.length / 4, vao: shape(() => layout(gl, new Float32Array(points), [4])) };
  });

  const starCount = 340;
  const stars = shape(() => {
    const points: number[] = [];
    for (let i = 0; i < starCount; i++) {
      // Spread evenly round the sky, always in the same places.
      const round = i * 2.39996;
      const up = 0.03 + ((i * 0.7548) % 1) ** 1.6 * 0.85;
      points.push(Math.sin(round) * 42, up * 42, Math.cos(round) * 42, -(0.55 + ((i * 0.5698) % 1) * 0.75));
    }
    layout(gl, new Float32Array(points), [4]);
  });

  const inkBuffer = { count: 0, buffer: null as WebGLBuffer | null };
  const inkShape = shape(() => {
    inkBuffer.buffer = layout(gl, null, [3]);
  });

  const cubeShape = (cubes: Float32Array) => ({
    count: cubes.length / 7,
    vao: shape(() => {
      const faces: number[] = [];
      for (let axis = 0; axis < 3; axis++) {
        for (const side of [-0.5, 0.5]) {
          for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [0.5, 0.5]]) {
            const point = [0, 0, 0];
            const normal = [0, 0, 0];
            point[axis] = side;
            point[(axis + 1) % 3] = u;
            point[(axis + 2) % 3] = v;
            normal[axis] = side * 2;
            faces.push(...point, ...normal);
          }
        }
      }
      layout(gl, new Float32Array(faces), [3, 3]);
      layout(gl, cubes, [4, 3], { first: 2, perInstance: true });
    }),
  });
  const clawdShape = cubeShape(clawdCubes(options.clawd));
  const berryShape = cubeShape(berryCubes(options.berry));
  const cabin = cubeShape(new Float32Array([0, 0, 0, 0, 0.851, 0.467, 0.341]));

  /* ---- Colours, read from the site's tokens ---- */

  const probe = document.createElement("i");
  probe.hidden = true;
  canvas.after(probe);
  const colour = { page: [1, 1, 1, 1] as Rgba, dot: [0, 0, 0, 1] as Rgba, coral: [1, 0.5, 0.3, 1] as Rgba, pale: [1, 1, 1, 1] as Rgba };
  let nightNow = 0; // the sky eases towards this
  let night = -1;

  function readColours() {
    const read = (token: string): Rgba => {
      probe.style.color = `var(${token})`;
      const [r, g, b, a = 1] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
      return [r / 255, g / 255, b / 255, a];
    };
    colour.page = read("--bg");
    colour.dot = read("--dither");
    colour.coral = read("--coral");
    colour.pale = read("--ivory");
    nightNow = colour.page[0] < 0.5 ? 1 : 0;
    if (night < 0 || still) night = nightNow;
  }
  readColours();

  /* ---- Size ---- */

  let width = 0;
  let height = 0;
  let dpr = 1;
  let quality = Math.min(window.devicePixelRatio || 1, 2);
  let words: Words = { titleRight: 0, rowTop: 0, rowBottom: 0 };
  function resize(around = words) {
    words = around;
    const box = canvas.getBoundingClientRect();
    width = box.width;
    height = box.height;
    dpr = quality;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
  }
  resize();

  /* ---- The camera ---- */

  // How far the visitor has turned the view, and the speed it is still turning at.
  const look = { yaw: 0, pitch: 0, speed: 0, held: false, letGo: -1e9, leanX: 0, leanY: 0 };
  const lean = { x: 0, y: 0 };
  let scrolled = 0;
  let scrollNow = 0;
  const born = performance.now();

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthFunc(gl.LEQUAL);

  function aimed(yaw: number, pitch: number, target: readonly number[], kmPx: number, centre: number[], opening: number) {
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    const right = [-cy, 0, -sy];
    const forward = [-sy * cp, -sp, cy * cp];
    const up = [-sy * sp, cp, cy * sp];
    const eye = target.map((t, i) => t - forward[i] * DISTANCE);
    return { right, up, forward, eye, focal: kmPx * DISTANCE, centre, opening, kmPx };
  }
  /** The place that is `depth` kilometres in front of the camera at this spot on the picture. */
  function unproject(cam: Camera, [x, y]: readonly number[], depth: number) {
    const [a, b] = [((x * canvas.width - cam.centre[0]) / cam.focal) * depth, ((y * canvas.height - cam.centre[1]) / cam.focal) * depth];
    return cam.eye.map((e, i) => e + cam.forward[i] * depth + cam.right[i] * a + cam.up[i] * b);
  }

  function camera(now: number) {
    const opening = still ? 1 : ease((now - born) / 2600);
    // The view: wide enough for Devil's Peak to Signal Hill on a desktop,
    // closer in on the Table and Lion's Head on a phone.
    const wide = clamp((width - 390) / 900, 0, 1);
    const across = mix(4.7, 8.4, wide);
    const base = beachTop() + 24 * dpr;
    // The summit stays clear of the words above it.
    const room = (height - words.rowBottom - 26) * dpr - base;
    const kmPx = Math.min((width * dpr) / across, room / (SUMMIT_SLOPE * DISTANCE));
    const target = [mix(-0.35, 0.1, wide), 0, 0.2];
    const sway = still ? 0 : Math.sin(now / 9000) * 0.05;
    const yaw = look.yaw + sway + lean.x * 0.1 + scrolled * 0.5 + (1 - opening) * -0.55;
    const pitch = clamp(PITCH + look.pitch + lean.y * 0.03 + scrolled * 0.5 + (1 - opening) * 0.75, 0.03, 1.3);
    return aimed(yaw, pitch, target, kmPx, [(width * dpr) / 2, base], opening);
  }
  type Camera = ReturnType<typeof aimed>;
  const beachTop = () => clamp(height * 0.075, 42, 64) * dpr;

  /** The height, in kilometres, that shows this many pixels from the top when the view is at rest. */
  function skyHeight(cam: Camera, fromTop: number, depth: number) {
    const slope = ((height - fromTop) * dpr - cam.centre[1]) / cam.focal;
    const [sin, cos] = [Math.sin(PITCH), Math.cos(PITCH)];
    const back = depth - 0.2;
    return (slope * (back * cos + DISTANCE) - back * sin) / (cos + slope * sin);
  }
  /** The open sky: beside the title if there is room there, otherwise between the words and the mountain. */
  function openSky(cam: Camera): { top: number; bottom: number; beside: boolean } {
    const beside = width - words.titleRight > 300;
    if (beside) return { top: 70, bottom: words.rowTop - 70, beside };
    const summit = height - (cam.centre[1] + cam.focal * SUMMIT_SLOPE) / dpr;
    return { top: words.rowBottom + 40, bottom: Math.max(words.rowBottom + 50, summit - 24), beside };
  }

  function toView(cam: Camera, p: readonly number[]) {
    const d = p.map((n, i) => n - cam.eye[i]);
    const dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    return [dot(cam.right), dot(cam.up), dot(cam.forward)];
  }
  /** Where a place lands on the canvas: pixels from the bottom left, and depth. */
  function toCanvas(cam: Camera, p: readonly number[]) {
    const [x, y, z] = toView(cam, p);
    return [cam.centre[0] + (cam.focal * x) / z, cam.centre[1] + (cam.focal * y) / z, (61 - 120 / z) / 59];
  }

  function aim(program: Program, cam: Camera) {
    program.use();
    gl!.uniform3fv(program.at("uEye"), cam.eye);
    // Columns of this matrix are right, up, forward, and the shader multiplies from the left.
    gl!.uniformMatrix3fv(program.at("uView"), false, [...cam.right, ...cam.up, ...cam.forward]);
    gl!.uniform4f(program.at("uLens"), cam.focal, canvas.width, canvas.height, dpr);
    gl!.uniform2fv(program.at("uCentre"), cam.centre);
    keepClear(program);
  }
  function keepClear(program: Program) {
    gl!.uniform4f(program.at("uWords"), words.titleRight * dpr, (height - words.rowTop) * dpr, (height - words.rowBottom) * dpr, dpr);
  }

  /* ---- Drawing ---- */

  function drawCubes(
    { count, vao }: { count: number; vao: WebGLVertexArrayObject },
    model: number[],
    turned: number[],
    { step = 0, outline = 0.9 }: { step?: number; outline?: number } = {},
  ) {
    cube.use();
    gl!.bindVertexArray(vao);
    gl!.uniformMatrix4fv(cube.at("uModel"), false, model);
    gl!.uniformMatrix3fv(cube.at("uTurn"), false, turned);
    gl!.uniform1f(cube.at("uStep"), step);
    // First a slightly bigger copy behind, in the page colour, to lift it off the dots.
    gl!.uniform1f(cube.at("uGrowBy"), outline);
    gl!.uniform1f(cube.at("uBack"), 0.35);
    gl!.uniform4f(cube.at("uFlat"), colour.page[0], colour.page[1], colour.page[2], 1);
    gl!.drawArraysInstanced(gl!.TRIANGLES, 0, 36, count);
    gl!.uniform1f(cube.at("uGrowBy"), 0.05);
    gl!.uniform1f(cube.at("uBack"), 0);
    gl!.uniform4f(cube.at("uFlat"), 0, 0, 0, 0);
    gl!.drawArraysInstanced(gl!.TRIANGLES, 0, 36, count);
  }

  /** Clawd and the strawberries stand on the beach, in canvas pixels. `cells` is how many cubes tall the model is. */
  function drawActor(what: { count: number; vao: WebGLVertexArrayObject }, actor: Actor, cells: number) {
    const scale = (actor.size / cells) * dpr;
    const stretch = actor.stretch ?? 1;
    const turned = turn(actor.yaw, 0.16, actor.roll ?? 0);
    const [sx, sy] = [(scale / stretch) * (2 / canvas.width), scale * stretch * (2 / canvas.height)];
    const sz = -0.012; // enough depth to sort its own cubes
    const mid = cells / 2; // turn about the middle, not the feet
    const [ox, oy] = [((actor.x * dpr) / canvas.width) * 2 - 1, ((actor.y * dpr + mid * scale * stretch) / canvas.height) * 2 - 1];
    const r = turned;
    const model = [
      r[0] * sx, r[1] * sy, r[2] * sz, 0,
      r[3] * sx, r[4] * sy, r[5] * sz, 0,
      r[6] * sx, r[7] * sy, r[8] * sz, 0,
      ox - r[3] * mid * sx, oy - r[4] * mid * sy, -r[5] * mid * sz, 1,
    ]; // prettier-ignore
    drawCubes(what, model, turned);
  }

  function render(now: number, cast: Cast, shot?: Shot) {
    const g = gl!;
    const time = shot ? shot.time : still ? 0 : (now - born) / 1000;
    if (shot) {
      [dpr, night, nightNow] = [shot.scale, shot.night, shot.night];
      height = canvas.height / dpr;
    }
    const cam = shot
      ? aimed(shot.yaw, shot.pitch, shot.target, canvas.width / shot.across, [shot.centre[0] * canvas.width, shot.centre[1] * canvas.height], 1)
      : camera(now);
    // The sky changes over a second or so when the theme does.
    night += (nightNow - night) * (still ? 1 : 0.045);
    if (Math.abs(night - nightNow) < 0.002) night = nightNow;

    g.viewport(0, 0, canvas.width, canvas.height);
    g.clearColor(colour.page[0], colour.page[1], colour.page[2], 1);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);

    // The sky.
    const sky = openSky(cam);
    g.depthMask(false);
    if (night > 0.02) {
      aim(specks, cam);
      g.bindVertexArray(stars);
      g.uniform3f(specks.at("uShift"), 0, 0, 0);
      g.uniform1f(specks.at("uTime"), time);
      g.uniform4f(specks.at("uDot"), colour.pale[0], colour.pale[1], colour.pale[2], night * 0.85);
      g.drawArrays(g.POINTS, 0, starCount);
    }
    aim(disc, cam);
    g.bindVertexArray(empty);
    const rise = still || shot ? 1 : ease((now - born - 500) / 2600);
    // The sun sits in the nek between the Table and Lion's Head, and sets when night comes.
    const sunUp = (1 - night) * rise;
    /** A sun or moon at a spot on the picture instead of a place in the world. */
    const hang = ([x, y, size]: [number, number, number]) => {
      const at = unproject(cam, [x, y], DISTANCE + SKY_DEPTH);
      g.uniform4f(disc.at("uDisc"), at[0], at[1], at[2], (size * dpr * (DISTANCE + SKY_DEPTH)) / cam.focal);
    };
    if (sunUp > 0.01 && (!shot || shot.sun)) {
      if (shot?.sun) hang(shot.sun);
      else g.uniform4f(disc.at("uDisc"), -2.5, mix(-1.4, 1.05, sunUp), SKY_DEPTH, 0.46);
      g.uniform1f(disc.at("uReach"), 2.3);
      g.uniform1f(disc.at("uMoon"), 0);
      g.uniform1f(disc.at("uPitch"), 6 * dpr);
      g.uniform1f(disc.at("uPulse"), 1 + 0.06 * Math.sin(time * 1.2));
      g.uniform4fv(disc.at("uColour"), colour.coral);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    if (night * rise > 0.01 && (!shot || shot.moon)) {
      const high = skyHeight(cam, sky.beside ? mix(sky.top, sky.bottom, 0.42) : mix(sky.top, sky.bottom, 0.5), SKY_DEPTH);
      const across = (sky.beside ? (words.titleRight + (width - words.titleRight) * 0.45) / width : 0.3) - 0.5;
      const away = (across * width * dpr * (DISTANCE + SKY_DEPTH)) / cam.focal;
      g.uniform4f(disc.at("uDisc"), -away, mix(0.3, high, night * rise), SKY_DEPTH, (30 * dpr * (DISTANCE + SKY_DEPTH)) / cam.focal);
      if (shot?.moon) hang(shot.moon);
      g.uniform1f(disc.at("uReach"), 1.2);
      g.uniform1f(disc.at("uMoon"), 1);
      g.uniform4f(disc.at("uColour"), colour.pale[0], colour.pale[1], colour.pale[2], night);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    g.depthMask(true);

    // The land: ridge lines first, then the solid that hides what is behind it.
    const grow = still || shot ? 1 : clamp((now - born) / 2400, 0, 1);
    const ground = (program: Program) => {
      aim(program, cam);
      g.uniform4f(program.at("uArea"), AREA.columns, AREA.rows, CELL, TOP);
      g.uniform1f(program.at("uGrow"), grow);
      g.uniform1f(program.at("uTime"), time);
    };
    ground(land);
    g.bindVertexArray(landShape);
    g.uniform4fv(land.at("uColour"), colour.dot);
    g.uniform1f(land.at("uFadeLow"), 0.35);
    for (const side of [-1, 1]) {
      g.uniform3f(land.at("uNudge"), side * 0.8 * dpr, 1.3 * dpr, 0.4);
      g.drawElements(g.TRIANGLES, landCount, g.UNSIGNED_SHORT, 0);
    }
    g.uniform4fv(land.at("uColour"), colour.page);
    g.uniform1f(land.at("uFadeLow"), 0);
    g.uniform3f(land.at("uNudge"), 0, 0, 0);
    g.drawElements(g.TRIANGLES, landCount, g.UNSIGNED_SHORT, 0);

    // Every point of the survey is a dot. The light is the sun's, or the moon's.
    ground(dots);
    g.bindVertexArray(empty);
    const stride = cam.kmPx * CELL < 4 * dpr ? 2 : 1;
    const grid = [
      Math.floor((AREA.columns + PAD.west + PAD.east) / stride),
      Math.floor((AREA.rows + PAD.north + PAD.south) / stride),
    ];
    g.uniform4i(dots.at("uGrid"), grid[0], grid[1], -PAD.west, -PAD.north);
    g.uniform1f(dots.at("uStride"), stride);
    // By day it comes from low behind the Lion's Head side, by night from the bay.
    const swing = still ? 0 : Math.sin(time * 0.1) * 0.2;
    const sun = [mix(-0.8, 0.75, night) + swing, mix(0.42, 0.34, night), mix(0.36, -0.42, night)];
    const long = Math.hypot(...sun);
    g.uniform3fv(dots.at("uLight"), sun.map((n) => n / long));
    g.uniform1f(dots.at("uNight"), night);
    // Mixed with the page here, so dots that overlap do not look darker.
    const solid = [0, 1, 2].map((i) => mix(colour.page[i], colour.dot[i], colour.dot[3]));
    g.uniform4f(dots.at("uDot"), solid[0], solid[1], solid[2], 1);
    g.uniform3f(dots.at("uCoral"), colour.coral[0], colour.coral[1], colour.coral[2]);
    g.uniform3f(dots.at("uPale"), colour.pale[0], colour.pale[1], colour.pale[2]);
    g.uniform1i(dots.at("uExtra"), 0);
    g.drawArrays(g.POINTS, 0, grid[0] * grid[1]);
    // The cliffs are all inside this part of the map.
    const cliffs = [CLIFFS.columns / stride, CLIFFS.rows / stride];
    g.uniform1i(dots.at("uExtra"), 1);
    g.uniform4i(dots.at("uGrid"), cliffs[0], cliffs[1], CLIFFS.firstColumn, CLIFFS.firstRow);
    g.drawArraysInstanced(g.POINTS, 0, cliffs[0] * cliffs[1], 5);

    // Clouds drift above the mountain; they never sit on it.
    const flat = shot ? aimed(0, PITCH, [0, 0, 0], cam.kmPx, cam.centre, 1) : cam;
    aim(specks, flat);
    g.uniform1f(specks.at("uTime"), time);
    const shown = clamp(cam.opening * 2 - 1, 0, 1);
    g.uniform4f(specks.at("uDot"), colour.dot[0], colour.dot[1], colour.dot[2], colour.dot[3] * 0.8 * shown);
    for (const [i, cloud] of clouds.entries()) {
      if (shot) {
        // Each one forms, drifts and thins out once in a loop, in turn.
        const spot = shot.clouds?.[i];
        if (!spot) continue;
        const life = (time / LOOP + i / clouds.length) % 1;
        const at = unproject(flat, [spot[0] + (life - 0.5) * 0.12, spot[1]], DISTANCE + CLOUD_DEPTH);
        g.uniform3f(specks.at("uShift"), at[0], at[1], at[2]);
        g.uniform4f(specks.at("uDot"), colour.dot[0], colour.dot[1], colour.dot[2], colour.dot[3] * 0.8 * clamp(Math.sin(life * Math.PI) * 4, 0, 1));
        g.bindVertexArray(cloud.vao);
        g.drawArrays(g.POINTS, 0, cloud.count);
        continue;
      }
      const x = ((((cloud.x - time * cloud.speed + 8) % 16) + 16) % 16) - 8;
      const high = skyHeight(cam, mix(sky.bottom, sky.top, cloud.up), CLOUD_DEPTH);
      g.uniform3f(specks.at("uShift"), x, high, CLOUD_DEPTH);
      g.bindVertexArray(cloud.vao);
      g.drawArrays(g.POINTS, 0, cloud.count);
    }

    drawInk(cam, time, shot);
    if (cam.opening > 0.9) drawCableCars(cam, time);

    if (shot && !shot.beach) return;

    // Everything on the beach is nearer than all of that.
    g.clear(g.DEPTH_BUFFER_BIT);
    beach.use();
    g.bindVertexArray(empty);
    g.uniform2f(beach.at("uSize"), canvas.width, canvas.height);
    g.uniform1f(beach.at("uTop"), beachTop());
    g.uniform1f(beach.at("uDpr"), dpr);
    g.uniform1f(beach.at("uTime"), time);
    g.uniform4fv(beach.at("uDot"), colour.dot);
    g.uniform3f(beach.at("uPage"), colour.page[0], colour.page[1], colour.page[2]);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.clear(g.DEPTH_BUFFER_BIT);

    for (const berry of cast.berries) if (berry.size > 1) drawActor(berryShape, berry, options.berry.rows.length);
    g.clear(g.DEPTH_BUFFER_BIT);
    drawActor(clawdShape, cast.clawd, options.clawd.rows.length);
    g.bindVertexArray(null);
  }

  /** The cables and the birds, as thin shapes measured in pixels. */
  function drawInk(cam: Camera, time: number, shot?: Shot) {
    const points: number[] = [];
    const line = (a: number[], b: number[], thick: number) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [(-dy / long) * thick * 0.5, (dx / long) * thick * 0.5];
      const corner = (p: number[], s: number) => points.push(p[0] + nx * s, p[1] + ny * s, p[2] - 0.004);
      corner(a, 1), corner(a, -1), corner(b, 1), corner(b, 1), corner(a, -1), corner(b, -1);
    };
    if (cam.opening > 0.9) line(toCanvas(cam, LOWER_STATION), toCanvas(cam, UPPER_STATION), 1.2 * dpr);
    if (shot ? shot.birds : !still) {
      const sky = openSky(cam);
      const across = (sky.beside ? (words.titleRight + (width - words.titleRight) * 0.6) / width : 0.72) - 0.5;
      const flock = shot?.birds && unproject(cam, shot.birds, DISTANCE + 1);
      const birdsAt = flock || [(-across * width * dpr) / cam.kmPx, skyHeight(cam, mix(sky.top, sky.bottom, sky.beside ? 0.85 : 0.35), 1), 1];
      for (let i = 0; i < 5; i++) {
        // They circle in the open sky, one behind the other.
        const round = time * 0.3 - i * 0.42;
        const at = [birdsAt[0] + Math.cos(round) * 0.55, birdsAt[1] + Math.sin(time * 0.2 + i * 0.7) * 0.05, birdsAt[2] + Math.sin(round) * 0.55];
        const body = toCanvas(cam, at);
        const wing = 0.075 * cam.kmPx;
        const flap = Math.sin(time * 9 + i * 1.7) * (Math.sin(time * 0.7 + i) > -0.2 ? 0.55 : 0.1) + 0.25;
        for (const side of [-1, 1]) line(body, [body[0] + side * wing, body[1] + wing * flap, body[2]], 1.6 * dpr);
      }
    }
    ink.use();
    keepClear(ink);
    gl!.bindVertexArray(inkShape);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, inkBuffer.buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(points), gl!.DYNAMIC_DRAW);
    gl!.uniform2f(ink.at("uSize"), canvas.width, canvas.height);
    gl!.uniform4fv(ink.at("uColour"), colour.dot);
    gl!.drawArrays(gl!.TRIANGLES, 0, points.length / 3);
  }

  /** Two cars on one cable: as one goes up, the other comes down. */
  function drawCableCars(cam: Camera, time: number) {
    const trip = time / (LOOP / 6); // three times up and three times down in a loop
    const ride = 0.5 - 0.5 * Math.cos(clamp(trip % 2 < 1 ? trip % 1 : 1 - (trip % 1), 0.04, 0.96) * Math.PI);
    for (const along of [ride, 1 - ride]) {
      const at = LOWER_STATION.map((n, i) => mix(n, UPPER_STATION[i], along));
      const [x, y, z] = toCanvas(cam, at);
      const size = Math.max(0.15 * cam.kmPx, 9 * dpr);
      // Turned to face down the cable, seen from wherever the camera is.
      const turned = turn(-Math.atan2(cam.forward[0], cam.forward[2]) + 0.35, 0.12);
      const [sx, sy, sz] = [(size * 2) / canvas.width, (size * 1.35) / canvas.height, -0.002];
      const model = [
        turned[0] * sx, turned[1] * sy, turned[2] * sz, 0,
        turned[3] * sx, turned[4] * sy, turned[5] * sz, 0,
        turned[6] * sx, turned[7] * sy, turned[8] * sz, 0,
        (x / canvas.width) * 2 - 1, ((y - size * 0.35) / canvas.height) * 2 - 1, z - 0.012, 1,
      ]; // prettier-ignore
      cube.use();
      drawCubes(cabin, model, turned, { outline: 0.35 });
    }
  }

  /* ---- Keeping it light ---- */

  const best = quality;
  let last = 0;
  let frames = 0;
  let spent = 0; // milliseconds those frames took
  let before = 0; // the frame time that made us draw fewer pixels
  let settled = false;
  let rested = false;
  let stuck = 0; // very long frames in a row
  /** Hands the graphics chip back. The page then returns to the flat drawing. */
  const giveUp = () => gl!.getExtension("WEBGL_lose_context")?.loseContext();

  /** Watches how long the frames take, and draws less if the device struggles. */
  function pace(gap: number, resting: boolean) {
    if (options.force) return;
    if (resting !== rested) {
      rested = resting;
      frames = spent = 0;
    }
    // One long gap is a hidden tab. Many in a row is a device that cannot do this.
    stuck = gap >= 250 ? stuck + 1 : 0;
    if (stuck > 5) return giveUp();
    if (gap >= 250) return;
    frames += 1;
    spent += gap;
    if (frames < 45) return;
    const each = spent / frames;
    frames = spent = 0;
    if (each > 48 && (quality <= 1 || settled || resting)) return giveUp();
    // At rest it draws fewer frames on purpose, so only a busy spell can say more.
    if (settled || resting || each <= 24) return;
    if (before && each > before * 0.85) {
      // Fewer pixels did not help, so the limit is elsewhere (a phone saving
      // its battery draws 30 frames a second whatever we do). Go back to sharp.
      settled = each <= 48;
      if (settled) quality = best;
      else quality = 1;
      resize();
    } else if (quality > 1) {
      before = each;
      quality = Math.max(1, quality * 0.75);
      resize();
    }
  }

  function busy(now: number) {
    return look.held || now - look.letGo < 1500 || now - born < 4000 || Math.abs(scrollNow - scrolled) > 0.001 || Math.abs(night - nightNow) > 0.01;
  }

  /** Moves the view on. Returns false when this frame can be skipped. */
  function step(now: number): boolean {
    const gap = now - last;
    if (!busy(now) && gap < 1000 / RESTING_FPS - 4) return false;
    const dt = Math.min(gap, 50) / 1000;
    if (last) pace(gap, !busy(now));
    last = now;
    if (!look.held) {
      look.yaw += look.speed * dt;
      look.speed *= Math.exp(-2.4 * dt);
      // Left alone for a while, the view drifts back to the front of the mountain.
      if (now - look.letGo > 3500) {
        const home = Math.round(look.yaw / (Math.PI * 2)) * Math.PI * 2;
        look.yaw += (home - look.yaw) * (1 - Math.exp(-0.9 * dt));
        look.pitch += (0 - look.pitch) * (1 - Math.exp(-0.9 * dt));
      }
    }
    lean.x += (look.leanX - lean.x) * (1 - Math.exp(-4 * dt));
    lean.y += (look.leanY - lean.y) * (1 - Math.exp(-4 * dt));
    scrolled += (scrollNow - scrolled) * (1 - Math.exp(-9 * dt));
    return true;
  }

  return {
    render,
    step,
    resize,
    readColours,
    /** The visitor drags the scene: turn the view by this many pixels. */
    drag(dx: number, dy: number, now: number) {
      const by = -dx * 0.0052;
      look.yaw += by;
      look.pitch = clamp(look.pitch + dy * 0.003, -0.08, 1);
      look.speed = still ? 0 : clamp(mix(look.speed, by * 60, 0.4), -2.5, 2.5);
      look.letGo = now;
    },
    hold(on: boolean, now: number) {
      look.held = on;
      if (on) look.speed = 0;
      look.letGo = now;
    },
    /** Where the mouse is over the scene, -1 to 1 each way. */
    lean(x: number, y: number) {
      look.leanX = x;
      look.leanY = y;
    },
    /** How far the scene has been scrolled away, 0 to 1. */
    scroll(amount: number) {
      scrollNow = still ? 0 : clamp(amount, 0, 1);
    },
    /** For the tests: the way the view is facing, in radians. */
    get yaw() {
      return look.yaw;
    },
  };
}

export type World = Exclude<Awaited<ReturnType<typeof createWorld>>, null>;
