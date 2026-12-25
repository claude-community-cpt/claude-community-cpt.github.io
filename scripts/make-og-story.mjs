// Draws the picture shown when a link to the 2026 story is shared: its first
// screen, without the buttons, at 1200x630 in public/og/2026.png.
//
// Run `npm run build`, then `node scripts/make-og-story.mjs`, and commit the
// picture. It only needs doing again if the story's first screen changes.
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const port = 4329;
const server = spawn(process.execPath, [fileURLToPath(new URL("serve.mjs", import.meta.url)), String(port)], { stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  await new Promise((ready, failed) => {
    server.stdout.once("data", ready);
    server.once("exit", () => failed(new Error(`could not start the server on port ${port}`)));
  });
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  // The 3D view, even on a computer without a graphics chip.
  await page.addInitScript(() => Object.assign(window, { force3d: true }));
  await page.goto(`http://localhost:${port}/2026/`);
  await page.waitForSelector("html.is-3d", { timeout: 30_000 });
  // Added from out here, so the page's security policy does not apply.
  await page.locator(".steps, .sound, .row, #next").evaluateAll((parts) => parts.forEach((part) => (part.style.visibility = "hidden")));
  await page.waitForTimeout(6000); // the mountain grows and the camera settles
  // A few flat colours, so a small palette keeps the file light enough for WhatsApp.
  await sharp(await page.screenshot()).png({ palette: true, colours: 48, effort: 10 }).toFile("public/og/2026.png");
  console.log("wrote public/og/2026.png");
} finally {
  await browser?.close();
  server.kill();
}
