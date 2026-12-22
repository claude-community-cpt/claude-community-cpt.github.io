// Makes src/assets/terrain/cape-town.png, the height map behind the 3D Table
// Mountain on the home page. You only need this to change the area or detail:
//
//   node scripts/make-terrain.mjs
//
// The heights are real. They come from the open Terrain Tiles on AWS
// (https://registry.opendata.aws/terrain-tiles/), which for Cape Town are
// NASA's SRTM survey, courtesy of the U.S. Geological Survey.
//
// Each pixel is one point on the ground, west to east and north to south.
//   Red:   height, 0 to 1100 metres
//   Green: the slope to the east   (128 is flat)
//   Blue:  the slope to the south  (128 is flat)
// The slopes are measured here, from the exact heights, because 256 steps of
// red are too coarse to shade a flat city from.
import sharp from "sharp";
import { AREA } from "../src/scripts/scene/area.mjs";

const ZOOM = 12;
const TILE = 256;
const out = "src/assets/terrain/cape-town.png";

const world = TILE * 2 ** ZOOM;
const toPixel = (lon, lat) => [
  ((lon + 180) / 360) * world,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * world,
];

const tiles = new Map();
async function tile(x, y) {
  const key = `${x}/${y}`;
  if (!tiles.has(key)) {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${key}.png`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    tiles.set(key, await sharp(Buffer.from(await response.arrayBuffer())).removeAlpha().raw().toBuffer());
  }
  return tiles.get(key);
}

async function heightAtPixel(px, py) {
  const data = await tile(Math.floor(px / TILE), Math.floor(py / TILE));
  const i = ((py % TILE) * TILE + (px % TILE)) * 3;
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
}

/** Height in metres at a place, blended from the four nearest measurements. */
async function heightAt(lon, lat) {
  const [x, y] = toPixel(lon, lat);
  const [x0, y0] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
  const [fx, fy] = [x - 0.5 - x0, y - 0.5 - y0];
  const [a, b, c, d] = await Promise.all([
    heightAtPixel(x0, y0),
    heightAtPixel(x0 + 1, y0),
    heightAtPixel(x0, y0 + 1),
    heightAtPixel(x0 + 1, y0 + 1),
  ]);
  return Math.max(0, (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy);
}

const { columns, rows, cell, centre, top } = AREA;
const metresPerDegree = 111_320;
const heights = new Float32Array(columns * rows);
for (let row = 0; row < rows; row++) {
  for (let col = 0; col < columns; col++) {
    const east = (col - (columns - 1) / 2) * cell;
    const south = (row - (rows - 1) / 2) * cell;
    const lat = centre.lat - south / metresPerDegree;
    const lon = centre.lon + east / (metresPerDegree * Math.cos((centre.lat * Math.PI) / 180));
    heights[row * columns + col] = await heightAt(lon, lat);
  }
}

const at = (col, row) => heights[Math.min(rows - 1, Math.max(0, row)) * columns + Math.min(columns - 1, Math.max(0, col))];
const byte = (n) => Math.min(255, Math.max(0, Math.round(n)));
const pixels = Buffer.alloc(columns * rows * 3);
for (let row = 0; row < rows; row++) {
  for (let col = 0; col < columns; col++) {
    const h = at(col, row);
    const i = (row * columns + col) * 3;
    // Any land at all is at least 1, so 0 always means sea.
    pixels[i] = h < 0.5 ? 0 : Math.max(1, byte((h / top) * 255));
    pixels[i + 1] = byte(128 + ((at(col + 1, row) - at(col - 1, row)) / (2 * cell)) * 64);
    pixels[i + 2] = byte(128 + ((at(col, row + 1) - at(col, row - 1)) / (2 * cell)) * 64);
  }
}
const info = await sharp(pixels, { raw: { width: columns, height: rows, channels: 3 } }).png({ compressionLevel: 9, effort: 10 }).toFile(out);
console.log(`${out}: ${columns} by ${rows}, ${Math.round(info.size / 1024)} KB, highest point ${Math.round(Math.max(...heights))} m`);
