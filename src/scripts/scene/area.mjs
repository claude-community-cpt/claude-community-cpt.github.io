// The piece of Cape Town that the 3D scene shows. Shared by the scene and by
// scripts/make-terrain.mjs, which reads the real heights for it. After changing
// anything here, run `node scripts/make-terrain.mjs` again.
export const AREA = {
  /** Points west to east, and north to south. */
  columns: 280,
  rows: 236,
  /** Metres between points. */
  cell: 50,
  /** The middle of the area: just below the front of Table Mountain. */
  centre: { lat: -33.948, lon: 18.41 },
  /** The height, in metres, that the brightest red in the map stands for. */
  top: 1100,
};
