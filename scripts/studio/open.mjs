// Opens the studio page in a browser and hands back a function that draws a view.
import { createServer } from "vite";
import { chromium } from "playwright";

export async function openStudio() {
  const server = await createServer({ configFile: false, root: process.cwd(), logLevel: "error", server: { port: 0 }, appType: "mpa" });
  await server.listen();
  const { readPixelArt } = await server.ssrLoadModule("/src/voxels.ts");
  const art = {
    clawd: await readPixelArt("src/assets/brand/creature.png", 15, { x: 13, y: 0 }),
    berry: await readPixelArt("src/assets/brand/strawberry.png", 3),
  };
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error));
  page.on("console", (m) => m.type() === "error" && console.error(m.text()));
  await page.addInitScript((given) => Object.assign(window, { art: given }), art);
  await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/studio/studio.html`);
  await page.waitForSelector("[data-ready]", { state: "attached" });
  return {
    /** Draws one picture (see Picture in studio.ts) and returns it as a PNG or JPEG. */
    async draw(picture, type = "image/png") {
      const data = await page.evaluate(
        ([what, format]) => {
          window.draw(what);
          return document.querySelector("#paper").toDataURL(format, 0.98);
        },
        [picture, type],
      );
      return Buffer.from(data.slice(data.indexOf(",") + 1), "base64");
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
