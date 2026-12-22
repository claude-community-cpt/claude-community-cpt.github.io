// Reads a pixel-art picture at build time, one letter per pixel, so the 3D
// scene can turn it into little cubes. The picture files stay the only source:
// nothing is redrawn.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

export interface PixelArt {
  columns: number;
  /** One string per row, top first. A space is empty; a letter is a colour. */
  rows: string[];
  /** The colours, in letter order: a is the first. */
  palette: string[];
}

/**
 * @param file  path from the project folder
 * @param size  how many picture pixels make one art pixel
 * @param from  where the first art pixel starts
 */
export async function readPixelArt(file: string, size: number, from = { x: 0, y: 0 }): Promise<PixelArt> {
  const { data, info } = await sharp(await readFile(join(process.cwd(), file)))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const palette: number[][] = [];
  const rows: string[] = [];
  const columns = Math.floor((info.width - from.x) / size);
  for (let y = from.y + Math.floor(size / 2); y < info.height; y += size) {
    let row = "";
    for (let col = 0; col < columns; col++) {
      const x = from.x + col * size + Math.floor(size / 2);
      const [r, g, b, a] = data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
      if (x < 0 || a < 128) {
        row += " ";
        continue;
      }
      // Colours that are nearly the same count as one.
      let i = palette.findIndex((c) => Math.abs(c[0] - r) + Math.abs(c[1] - g) + Math.abs(c[2] - b) < 40);
      if (i < 0) i = palette.push([r, g, b]) - 1;
      row += String.fromCharCode(97 + i);
    }
    rows.push(row);
  }
  while (rows.length && !rows[0].trim()) rows.shift();
  while (rows.length && !rows.at(-1)!.trim()) rows.pop();
  return { columns, rows, palette: palette.map((c) => `#${c.map((n) => n.toString(16).padStart(2, "0")).join("")}`) };
}
