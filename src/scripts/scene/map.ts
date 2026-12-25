// The heights of Table Mountain, as a small picture. Used by the home page's
// scene and by the 2026 story.
import mapUrl from "../../assets/terrain/cape-town.png?url";

export async function loadMap(): Promise<ImageBitmap> {
  const response = await fetch(mapUrl);
  if (!response.ok) throw new Error(`the height map answered ${response.status}`);
  // The numbers in the picture are heights, so the browser must not adjust its colours.
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}
