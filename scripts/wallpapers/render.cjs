// Draws the wallpapers on the Downloads page. See README.md in this folder.
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const out = path.resolve(__dirname, '../../public/downloads/wallpapers');
const designs = ['mountain', 'plate', 'stickers'];
const themes = { light: 'day', dark: 'night' };
// Width by height. One size per screen shape; smaller screens scale these down.
const sizes = ['1290x2796', '1440x3200', '2048x2732', '3456x2234', '3840x2160', '3440x1440', '5120x1440'];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  fs.mkdirSync(out, { recursive: true });
  for (const design of designs) for (const [theme, label] of Object.entries(themes)) for (const size of sizes) {
    const [width, height] = size.split('x').map(Number);
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(`file://${__dirname}/wall.html?design=${design}&theme=${theme}`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    });
    const shot = await page.screenshot({ type: 'png' });
    await page.close();
    // 256 colours keeps the files small and looks the same for flat artwork.
    const file = path.join(out, `claude-cape-town-${design}-${label}-${size}.png`);
    await sharp(shot).png({ palette: true, colours: 256, quality: 100, dither: 1, effort: 10 }).toFile(file);
    console.log(path.basename(file), Math.round(fs.statSync(file).size / 1024) + ' KB');
  }
  await browser.close();
})();
