// The demos people shared after a build day, for /demos/ and the event pages.
// scripts/fetch-demos.mjs gets them from the build-days repository before each
// build. There are none until it has run.
import type { ImageMetadata } from "astro";

interface Demo {
  /** The event's file name, which is also its address: /events/<event>/ */
  event: string;
  slug: string;
  title: string;
  by: string;
  track: string;
  idea: string;
  /** Where it can be opened, if it is online. */
  link?: string;
  code: string;
  picture: string;
}

const lists = import.meta.glob<{ default: Demo[] }>("./assets/demos/demos.json", { eager: true });
const pictures = import.meta.glob<{ default: ImageMetadata }>("./assets/demos/*.{jpg,jpeg,png,webp}", { eager: true });

export const demos = Object.values(lists)
  .flatMap((list) => list.default)
  .map((demo) => ({ ...demo, picture: pictures[`./assets/demos/${demo.picture}`].default }));

export const demosFrom = (event: string) => demos.filter((demo) => demo.event === event);
