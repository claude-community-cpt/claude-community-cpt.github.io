import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { isLive } from "../src/scripts/form-ids";
import { readDemo } from "../scripts/fetch-demos.mjs";

// Every page of the site. Add new pages here.
const pages = ["/", "/events/", "/speak/", "/partner/", "/join/", "/build/", "/demos/", "/downloads/", "/privacy/", "/2026/", "/404.html"];

function isLuma(url: string) {
  try {
    return ["luma.com", "lu.ma"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Fail the test on any browser console error, including blocked-by-CSP messages. */
function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (msg) => {
    // Luma's own frame logs its own errors; only this site's are ours to fix.
    if (msg.type() === "error" && !isLuma(msg.location().url)) errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

// Luma and the form services are outside the site; tests never call them.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(luma\.com|lu\.ma|docs\.google\.com)\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>stub</title>" }),
  );
});

for (const path of pages) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${path} renders cleanly in ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      const errors = watchConsole(page);
      await page.goto(path);

      await expect(page.locator("h1")).toHaveCount(1);
      // The story has a bar of its own in place of the site header.
      await expect(page.locator(path === "/2026/" ? "header.story-bar" : "header.site-header")).toBeVisible();
      await expect(page.locator("footer.site-footer")).toBeVisible();

      // Nothing may be wider than the screen.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);

      // Automated accessibility checks, including colour contrast.
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).exclude("iframe").analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

      expect(errors).toEqual([]);
    });
  }
}

test("head has the SEO and security tags", async ({ page }) => {
  await page.goto("/events/");
  await expect(page).toHaveTitle(/Events \| Claude Community Cape Town/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://claudecapetown.com/events/");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.{50,}/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://claudecapetown.com/og.png");
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("require-trusted-types-for 'script'");
  expect(csp).not.toContain("unsafe-inline");
});

test("the home page title says what the community does, and names the site for Google", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^Claude Community Cape Town: .*meetups/);
  const data = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(data.map((json) => JSON.parse(json)["@type"])).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
});

test("a shared link says which community it is", async ({ page }) => {
  for (const path of ["/events/", "/join/", "/speak/", "/partner/"]) {
    await page.goto(path);
    for (const tag of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
      await expect(page.locator(tag), path).toHaveAttribute("content", /Claude Community Cape Town/);
    }
  }
});

test("a shared event link shows its date, its place and its own picture", async ({ page, request }) => {
  await page.goto("/events/2026-12-05-claude-and-coffee/");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Sat 5 Dec: Claude & Coffee Meetup, Cape Town");
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /^Saturday, 5 December 2026, 09:00 to 13:00 at Roamwork Harrington\./);
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toBe("https://claudecapetown.com/og/2026-12-05-claude-and-coffee.png");
  expect((await request.get(new URL(image!).pathname)).status()).toBe(200);

  // Google asks for event times in local time with the offset.
  const data = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((json) => JSON.parse(json));
  const event = data.find((item) => item["@type"] === "Event");
  expect(event.startDate).toBe("2026-12-05T09:00:00+02:00");
  expect(event.endDate).toBe("2026-12-05T13:00:00+02:00");
  expect(event.image).toBe(image);
});

test("robots, sitemap, llms.txt, icons and security.txt are served", async ({ request }) => {
  for (const path of ["/robots.txt", "/sitemap-index.xml", "/sitemap-0.xml", "/llms.txt", "/.well-known/security.txt", "/og.png", "/favicon.ico", "/favicon-96.png", "/CNAME"]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test("robots.txt lets every crawler in and points to the sitemap", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/^User-agent: \*$/m);
  expect(robots).toMatch(/^Sitemap: https:\/\/claudecapetown\.com\/sitemap-index\.xml$/m);
  expect(robots).not.toMatch(/^Disallow:/m);
});

test("the sitemap lists every real page and no short links", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap-0.xml")).text();
  for (const path of ["/", "/events/", "/events/2026-12-05-claude-and-coffee/", "/join/", "/speak/", "/partner/", "/build/", "/demos/", "/privacy/", "/2026/"]) {
    expect(sitemap, path).toContain(`<loc>https://claudecapetown.com${path}</loc>`);
  }
  for (const path of ["/gallery/", "/404/"]) {
    expect(sitemap, path).not.toContain(`<loc>https://claudecapetown.com${path}</loc>`);
  }
});

test("llms.txt follows the llmstxt.org layout and lists the events", async ({ request }) => {
  const text = await (await request.get("/llms.txt")).text();
  expect(text).toMatch(/^# Claude Community Cape Town\n\n> /);
  expect(text).toContain("## Upcoming events");
  expect(text).toContain("- [Claude Kickoff Build](https://claudecapetown.com/events/2026-08-27-claude-kickoff-build/): ");
  expect(text).not.toMatch(/whatsapp/i);
});

test("theme follows the system, and the switch overrides and remembers", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/speak/");
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe("rgb(26, 25, 23)");

  if (!(await page.locator(".theme-btn").isVisible())) await page.locator(".menu-btn").click();
  await page.locator(".theme-btn").click();
  await expect.poll(background).toBe("rgb(250, 249, 245)");

  await page.reload();
  expect(await background()).toBe("rgb(250, 249, 245)");
});

test("events are split into upcoming and past, with Luma embeds", async ({ page }) => {
  await page.goto("/events/");
  const upcoming = page.locator("#upcoming article");
  const past = page.locator("#past article");
  expect((await upcoming.count()) + (await past.count())).toBeGreaterThan(3);
  await expect(past.first()).toBeVisible();
  for (const frame of await page.locator("#upcoming iframe.luma").all()) {
    await expect(frame).toHaveAttribute("src", /^https:\/\/luma\.com\/embed\/event\/evt-[A-Za-z0-9]+\/simple$/);
    await expect(frame).toHaveAttribute("title", /Register on Luma/);
  }
});

test("every event has its own page with event data for search engines", async ({ page }) => {
  await page.goto("/events/");
  const link = page.locator("#past article h3 a").first();
  const title = await link.textContent();
  await link.click();
  await expect(page.locator("h1")).toHaveText(title!);
  const data = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(data.some((json) => JSON.parse(json)["@type"] === "Event")).toBe(true);
});

test("old #/ links from the single-page site still work", async ({ page }) => {
  await page.goto("/#/events/past");
  await expect(page).toHaveURL(/\/events\/#past$/);
  await page.goto("/#/join");
  await expect(page).toHaveURL(/\/join\/$/);
});

test("the phone menu opens and closes", async ({ page, isMobile }) => {
  test.skip(!isMobile, "desktop shows the links in the header");
  await page.goto("/");
  const nav = page.locator("#site-nav");
  await expect(nav).toBeHidden();
  await page.locator(".menu-btn").click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
});

// An event that has photos on the site.
const eventWithPhotos = "/events/2026-08-27-claude-kickoff-build/";

test("event photos open full size, step through and close with Escape", async ({ page }) => {
  await page.goto(eventWithPhotos);
  const links = page.locator("[data-gallery] a");
  const total = await links.count();
  expect(total).toBeGreaterThan(1);
  await links.first().click();
  const box = page.locator("dialog.lightbox");
  const photo = box.locator("img");
  const count = box.locator("[data-count]");
  await expect(box).toBeVisible();
  await expect(count).toHaveText(`1 of ${total}`);
  const showsPhoto = async (n: number) =>
    expect.poll(() => photo.evaluate((el: HTMLImageElement) => new URL(el.src).pathname)).toBe(await links.nth(n).getAttribute("href"));
  await showsPhoto(0);

  await box.locator("[data-next]").click();
  await expect(count).toHaveText(`2 of ${total}`);
  await showsPhoto(1);

  await page.keyboard.press("ArrowRight");
  await expect(count).toHaveText(`3 of ${total}`);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(count).toHaveText(`1 of ${total}`);
  // Going back from the first photo wraps round to the last.
  await box.locator("[data-prev]").click();
  await expect(count).toHaveText(`${total} of ${total}`);

  // Nothing in the full-screen view may run off the screen.
  const view = page.viewportSize()!;
  for (const part of [photo, box.locator("[data-prev]"), box.locator("[data-next]"), box.locator(".close"), count]) {
    const edges = (await part.boundingBox())!;
    expect(edges.x).toBeGreaterThanOrEqual(0);
    expect(edges.y).toBeGreaterThanOrEqual(0);
    expect(edges.x + edges.width).toBeLessThanOrEqual(view.width + 1);
    expect(edges.y + edges.height).toBeLessThanOrEqual(view.height + 1);
  }

  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(links.last()).toBeFocused();
});

test("the coffee morning's photographer is credited beside the photos", async ({ page }) => {
  for (const [path, part] of [["/events/2026-12-05-claude-and-coffee/", "#photos"], ["/2026/", "#coffee"]]) {
    await page.goto(path);
    await expect(page.locator(part), path).toContainText("Photos by Elan van Biljon");
    await expect(page.locator(part).getByRole("link", { name: "@my.lovely.limbo" }), path).toHaveAttribute("href", "https://www.instagram.com/my.lovely.limbo/");
  }
});

test("the full-screen photo view has no accessibility violations", async ({ page }) => {
  await page.goto(eventWithPhotos);
  await page.locator("[data-gallery] a").first().click();
  await expect(page.locator("dialog.lightbox")).toBeVisible();
  const results = await new AxeBuilder({ page }).include("dialog.lightbox").analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("past events show a photo strip that leads to the photos", async ({ page }) => {
  await page.goto("/events/");
  // More than one past event has photos; follow the strip of the one the photo tests use.
  const strip = page.locator(`#past a.strip[href="${eventWithPhotos}#photos"]`);
  await expect(strip).toBeVisible();
  await strip.click();
  await expect(page).toHaveURL(new RegExp(`${eventWithPhotos}#photos$`));
  await expect(page.locator("#photos [data-gallery]")).toBeVisible();
});

test("the old gallery address forwards to events", async ({ request }) => {
  expect(await (await request.get("/gallery/")).text()).toContain("/events/#past");
});

test("the next event box and the Claude radio caption are links", async ({ page }) => {
  await page.goto("/");
  const ticket = page.locator("a.ticket");
  if (await ticket.count()) await expect(ticket).toHaveAttribute("href", /^\/events\/[\w-]+\/$/);
  await expect(page.locator("a.nowplaying")).toHaveAttribute("href", "https://www.youtube.com/watch?v=tRsQsTMvPNg");
});

test("the Luma frame is wide enough to use and the sticker spins when clicked", async ({ page }) => {
  await page.goto("/events/");
  const frame = page.locator("iframe.luma").first();
  if (await frame.count()) {
    const size = (await frame.boundingBox())!;
    expect(size.width).toBeGreaterThan(Math.min(page.viewportSize()!.width - 60, 600));
  }
  await page.goto("/");
  // Clawd on the home page: plain, then happy when tickled, then dizzy from spinning.
  const clawd = page.locator("button.sticker[data-mood]");
  await clawd.scrollIntoViewIfNeeded();
  const shown = clawd.locator("img.is-shown");
  await expect(shown).toHaveCount(1);
  const plain = await shown.getAttribute("src");
  await clawd.click();
  await expect(clawd).toHaveAttribute("data-mood", "1");
  await expect(shown).not.toHaveAttribute("src", plain!);
  await clawd.click();
  await expect(clawd).toHaveAttribute("data-mood", "2");
  await expect(clawd).toHaveClass(/is-spinning/);
  await expect(shown).toHaveCount(1);
});

test("a page sticker spins when clicked", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/join/");
  const sticker = page.locator("button.sticker");
  await sticker.click();
  await expect(sticker).toHaveClass(/is-spinning/);
});

test("each ambassador card is one link to their LinkedIn profile", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("a.host");
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) {
    await expect(card).toHaveAttribute("href", /^https:\/\/www\.linkedin\.com\/in\//);
  }
  // The two cards fill the width of the page content.
  const wrap = (await page.locator("#hosts-title").locator("xpath=ancestor::div[contains(@class,'wrap')]").boundingBox())!;
  const last = (await cards.last().boundingBox())!;
  if (page.viewportSize()!.width > 700) expect(wrap.x + wrap.width - (last.x + last.width)).toBeLessThan(80);
});

test("the talk form sends to Google Forms and confirms", async ({ page }) => {
  let posted = "";
  await page.route("https://docs.google.com/forms/**", async (route) => {
    posted = route.request().url();
    await route.fulfill({ status: 200, body: "" });
  });
  await page.goto("/speak/");
  const form = page.locator("#speak-form");
  await form.locator("[name=name]").fill("Test Person");
  await form.locator("[name=email]").fill("test@example.com");
  await form.locator("[name=topic]").fill("What I built with Claude");
  await page.waitForTimeout(2600); // the form ignores anything faster than a person
  await form.locator("button[type=submit]").click();
  await expect(page.locator("#speak-form-done")).toBeVisible();
  expect(posted).toContain("/formResponse");
});

test("a bot that fills the hidden field is not sent anywhere", async ({ page }) => {
  let posted = false;
  await page.route("https://docs.google.com/forms/**", async (route) => {
    posted = true;
    await route.fulfill({ status: 200, body: "" });
  });
  await page.goto("/speak/");
  const form = page.locator("#speak-form");
  await form.locator("[name=name]").fill("Bot");
  await form.locator("[name=email]").fill("bot@example.com");
  await form.locator("[name=topic]").fill("Spam");
  await form.locator("[name=company_url]").evaluate((el: HTMLInputElement) => (el.value = "http://spam.example"));
  await page.waitForTimeout(2600);
  await form.locator("button[type=submit]").click();
  await expect(page.locator("#speak-form-done")).toBeVisible();
  expect(posted).toBe(false);
});

// With an empty calendar, the home page and the Events page say when events
// return (SITE.betweenEvents in src/lib.ts) and point to the ways to join.
test("with nothing upcoming, the site says when events return", async ({ page }) => {
  await page.goto("/events/");
  if ((await page.locator("#upcoming article").count()) > 0) return;
  await expect(page.locator("#upcoming .empty")).toContainText("New events are coming");

  await page.goto("/");
  const next = page.locator("section.next");
  await expect(next.getByRole("heading", { level: 2 })).toBeVisible();
  await expect(next).toContainText("New events are coming");
  await next.getByRole("link", { name: "Join the community" }).click();
  await expect(page).toHaveURL(/\/events\/#join$/);
  await expect(page.locator("#join-title")).toBeInViewport();
});

// The year's round-up on the home page (SITE.roundup in src/lib.ts): one card
// per event, each a link to its page, with a photo where the event has some.
test("the home page rounds up the year's events as cards that lead to each event", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator("#roundup a.tile");
  if ((await cards.count()) === 0) return;
  await expect(page.locator("#roundup-title")).toBeVisible();
  for (const card of await cards.all()) await expect(card).toHaveAttribute("href", /^\/events\/[\w-]+\/$/);
  await expect(page.locator("#roundup .picture img").first()).toBeVisible();
  // No event appears twice on the home page.
  await expect(page.locator("#past-title")).toHaveCount(0);

  const title = (await cards.first().locator("h3").textContent())!.trim();
  await cards.first().click();
  await expect(page.locator("h1")).toHaveText(title);
});

test("no page ever links to the WhatsApp group itself", async ({ page }) => {
  for (const path of ["/join/", "/events/"]) {
    await page.goto(path);
    await expect(page.locator('a[href*="whatsapp.com"], a[href*="wa.me"]'), path).toHaveCount(0);
  }
});

test("the events page invites people to join, with the ways to do it", async ({ page }) => {
  await page.goto("/events/");
  const join = page.locator("#upcoming .join");
  await expect(join.getByRole("heading", { name: "Join the community" })).toBeVisible();
  await expect(join.getByRole("link", { name: "Luma calendar" })).toHaveAttribute("href", /^https:\/\/luma\.com\//);
  await expect(join.getByRole("link", { name: "Discord" })).toHaveAttribute("href", /^https:\/\/discord\.gg\//);
  await expect(join.getByRole("link", { name: /on LinkedIn$/ })).toHaveCount(2);
  await join.getByRole("link", { name: "WhatsApp group" }).click();
  await expect(page).toHaveURL(/\/join\/#whatsapp$/);
  await expect(page.locator("#whatsapp-title")).toBeInViewport();
});

// If the request form ever loses its Google Form (src/scripts/form-ids.ts),
// the page says to ask an ambassador instead.
test("the join page takes WhatsApp requests, or says who to ask", async ({ page }) => {
  let posted = "";
  let sent = "";
  await page.route("https://docs.google.com/forms/**", async (route) => {
    posted = route.request().url();
    sent = route.request().postData() ?? "";
    await route.fulfill({ status: 200, body: "" });
  });
  await page.goto("/join/");
  await expect(page.locator("form")).toHaveCount(isLive("whatsapp-form") ? 1 : 0);
  if (!isLive("whatsapp-form")) {
    await expect(page.locator("#whatsapp")).toContainText("Ask an ambassador at an event");
    return;
  }
  const form = page.locator("#whatsapp-form");
  await form.locator("[name=name]").fill("Test Person");
  await form.locator("[name=phone]").fill("not a number");
  await page.waitForTimeout(2600); // the form ignores anything faster than a person
  await form.locator("button[type=submit]").click();
  await expect(form).toBeVisible();
  expect(posted).toBe("");
  await form.locator("[name=phone]").fill("+27 82 123 4567");
  await form.locator("[name=about]").selectOption("Event");
  await form.locator("button[type=submit]").click();
  await expect(page.locator("#whatsapp-form-done")).toBeVisible();
  expect(posted).toContain("/formResponse");
  expect(sent).toContain("+27 82 123 4567");
  expect(sent).toContain("Event");
});

test("the event page lines its sections up on the same two columns", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/events/");
  const href = await page.locator("#past a[href^='/events/']").first().getAttribute("href");
  await page.goto(href!);
  const rows = page.locator(".event-body .split");
  expect(await rows.count()).toBeGreaterThan(1);
  const edges = [];
  for (const row of await rows.all()) {
    const label = (await row.locator(":scope > *").first().boundingBox())!;
    const content = (await row.locator(":scope > *").nth(1).boundingBox())!;
    edges.push([Math.round(label.x), Math.round(content.x)]);
  }
  // Every heading starts on one line down the page, and so does every content block.
  for (const [label, content] of edges) {
    expect(label).toBe(edges[0][0]);
    expect(content).toBe(edges[0][1]);
  }
});

test("the mountain scene: a click drops a strawberry and poking Clawd makes him speak", async ({ page }) => {
  await page.goto("/");
  const scene = page.locator("[data-scene]");
  await scene.scrollIntoViewIfNeeded();
  const before = await scene.locator(".berry").count();
  const box = (await scene.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + 30);
  await expect(scene.locator(".berry")).toHaveCount(before + 1);
  const clawd = (await scene.locator("[data-clawd]").boundingBox())!;
  await page.mouse.click(clawd.x + clawd.width / 2, clawd.y + clawd.height / 2);
  await expect(scene.locator("[data-bubble]")).toHaveClass(/is-on/);
  await expect(scene.locator(".berry")).toHaveCount(before + 1);
});

test("with reduced motion Clawd still strolls along the shore", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const clawd = page.locator("[data-clawd]");
  await clawd.scrollIntoViewIfNeeded();
  const start = (await clawd.boundingBox())!.x;
  await expect.poll(async () => (await clawd.boundingBox())!.x, { timeout: 5000 }).toBeGreaterThan(start + 5);
});

/** Opens the home page with the 3D mountain on, even on a computer without a graphics chip. */
async function open3d(page: Page) {
  await page.addInitScript(() => Object.assign(window, { force3d: true }));
  await page.goto("/");
  await expect(page.locator("[data-scene]")).toHaveClass(/is-3d/, { timeout: 15_000 });
  return page.locator("[data-scene]");
}

test("the 3D mountain takes over, turns when dragged, and still takes a click", async ({ page, isMobile }) => {
  const errors = watchConsole(page);
  const scene = await open3d(page);
  await expect(scene.locator("canvas")).toBeVisible();
  const box = (await scene.boundingBox())!;
  const view = page.viewportSize()!;
  const [x, y] = [box.x + box.width * 0.6, Math.min(view.height, box.y + box.height) - 150];
  const before = await scene.locator(".berry").count();
  if (!isMobile) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y, { steps: 3 });
    await expect(scene).toHaveClass(/is-held/);
    await page.mouse.up();
    await expect(scene).not.toHaveClass(/is-held/);
    // A drag is not a click: no strawberry.
    await expect(scene.locator(".berry")).toHaveCount(before);
  }
  await page.mouse.click(x, y);
  await expect(scene.locator(".berry")).toHaveCount(before + 1);
  expect(errors).toEqual([]);
});

test("the mountain can be paused, and played again", async ({ page }) => {
  await page.goto("/");
  const clawd = page.locator("[data-clawd]");
  const button = page.getByRole("button", { name: "Pause" });
  await button.click();
  const at = (await clawd.boundingBox())!.x;
  await page.waitForTimeout(700);
  expect((await clawd.boundingBox())!.x).toBe(at);
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(async () => (await clawd.boundingBox())!.x, { timeout: 5000 }).not.toBe(at);
});

test("without 3D graphics the flat mountain stays", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  const errors = watchConsole(page);
  await page.goto("/");
  await page.waitForTimeout(1500);
  const scene = page.locator("[data-scene]");
  await expect(scene).not.toHaveClass(/is-3d/);
  await expect(scene.locator("canvas")).toHaveCSS("opacity", "0");
  await expect(scene.locator("[data-clawd]")).toBeVisible();
  expect(errors).toEqual([]);
});

test("things that move with scrolling really do", async ({ page }) => {
  await page.goto("/");
  const works = await page.evaluate(() => CSS.supports("animation-timeline: view()"));
  test.skip(!works, "this browser has no scroll animations");
  const names = await page.evaluate(() => [...document.querySelectorAll(".reveal, .calendar .old")].map((el) => getComputedStyle(el).animationName));
  expect(names.length).toBeGreaterThan(0);
  expect(names).not.toContain("none");
});

test("an event's title travels from its card to its page", async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener("pagereveal", (event) => {
      const move = (event as Event & { viewTransition?: { ready: Promise<void> } }).viewTransition;
      void move?.ready.then(() => {
        const parts = document.getAnimations().map((a) => (a.effect as KeyframeEffect).pseudoElement);
        document.documentElement.dataset.moved = parts.join(" ");
      });
    });
  });
  await page.goto("/events/");
  const works = await page.evaluate(() => "onpagereveal" in window);
  test.skip(!works, "this browser has no moves between pages");
  await page.locator("#past article h3 a").first().click();
  await expect(page.locator("html")).toHaveAttribute("data-moved", /group\(event-title\)/);
});

test("an event page leads on to the events around it", async ({ page }) => {
  await page.goto(eventWithPhotos);
  await expect(page.locator("a.cover")).toHaveAttribute("href", "#photos");
  const later = page.getByRole("navigation", { name: "Other events" }).getByRole("link", { name: /Later event/ });
  const title = await later.locator(".title").textContent();
  await later.click();
  await expect(page.locator("h1")).toHaveText(title!);
});

test("the Downloads page points out the wallpaper size for this screen", async ({ browser }) => {
  for (const [screen, touch, size] of [
    [{ width: 390, height: 844 }, true, "1440x3200"],
    [{ width: 1728, height: 1117 }, false, "3456x2234"],
    [{ width: 3440, height: 1440 }, false, "3440x1440"],
  ] as const) {
    const page = await browser.newPage({ screen, viewport: { width: screen.width, height: 800 }, hasTouch: touch, isMobile: touch, userAgent: "test" });
    await page.goto("/downloads/");
    await expect(page.locator("[data-fit-note]")).toBeVisible();
    // One per picture, and nothing taken away.
    const pictures = await page.locator(".versions > li").count();
    await expect(page.locator("[data-fit]")).toHaveCount(pictures);
    await expect(page.locator(`[data-fit][data-size="${size}"]`)).toHaveCount(pictures);
    await page.close();
  }
});

/* ---- The 2026 story ---- */

const chapter = (page: Page, id: string) => page.evaluate((to) => document.getElementById(to)!.scrollIntoView({ behavior: "instant" }), id);

test("the home page leads to the 2026 story, and the story leads home", async ({ page }) => {
  await page.goto("/");
  // Once the round-up moves on to another year (SITE.roundup), its link does too.
  const link = page.locator('#roundup a[href="/2026/"]');
  if (await link.count()) {
    await link.click();
    await expect(page).toHaveURL(/\/2026\/$/);
  } else await page.goto("/2026/");
  await page.getByRole("link", { name: "Claude Community Cape Town, home" }).click();
  await expect(page).toHaveURL(/4321\/$/);
});

test("a shared link to the story has its own picture", async ({ page, request }) => {
  await page.goto("/2026/");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Cape Town 2026, wrapped | Claude Community Cape Town");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toBe("https://claudecapetown.com/og/2026.png");
  expect((await request.get(new URL(image!).pathname)).status()).toBe(200);
});

test("every chapter of the story is readable, whatever the theme", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/2026/");
  const ids = await page.locator(".chapter").evaluateAll((all) => all.map((one) => one.id));
  // One step in the bar for each chapter, in the same order.
  expect(await page.locator(".steps a").evaluateAll((all) => all.map((one) => one.getAttribute("href")!.slice(1)))).toEqual(ids);
  for (const id of ids) {
    await chapter(page, id);
    await expect(page.locator(`.steps a[href="#${id}"]`)).toHaveAttribute("aria-current", "step");
    const axe = await new AxeBuilder({ page }).include(`#${id}`).include(".story-bar").withRules(["color-contrast", "target-size"]).analyze();
    expect(axe.violations.map((v) => `${id}, ${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  }
});

/** Presses Save and gives the file, after checking that it is a card. */
async function saveCard(page: Page) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save the card" }).click()]);
  expect(download.suggestedFilename()).toBe("claude-cape-town-2026.png");
  const file = readFileSync(await download.path());
  const { format, width, height } = await sharp(file).metadata();
  expect([format, width, height]).toEqual(["png", 1080, 1350]);
  await expect(page.locator("#save-note")).toContainText("Look in your downloads");
  return file;
}

test("the story's card downloads, with what the visitor chose", async ({ page }) => {
  const errors = watchConsole(page);
  // Without 3D the same choices always draw the same card, so two cards can be compared.
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (...all: unknown[]) => unknown;
    Object.assign(HTMLCanvasElement.prototype, {
      getContext(this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith("webgl") ? null : real.call(this, kind, ...rest);
      },
    });
  });
  await page.goto("/2026/");
  await chapter(page, "card");
  const picture = page.locator("#picture img");
  await expect(picture).toHaveAttribute("alt", /0 of 5 events/);
  await page.getByRole("checkbox", { name: "Build Day" }).check();
  await page.getByRole("checkbox", { name: "Claude & Coffee" }).check();
  await page.getByRole("radio", { name: "Night" }).check();
  const nameless = await saveCard(page);
  await expect(picture).toHaveAttribute("alt", /2 of 5 events/);
  // The corner has the colour of the night sky, --night in tokens.css.
  const corner = await sharp(nameless).extract({ left: 4, top: 4, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  expect([...corner]).toEqual([0x1a, 0x19, 0x17]);

  // Straight from the last letter to Save, without waiting for the card to be drawn again.
  await page.getByRole("textbox", { name: "Your name" }).fill("Thandi");
  const named = await saveCard(page);
  expect(named.equals(nameless)).toBe(false);
  // The file is the card on the page.
  expect(await picture.getAttribute("src")).toBe(`data:image/png;base64,${named.toString("base64")}`);
  expect(errors).toEqual([]);
});

test("the story's agent fetches every strawberry, and the tables mix", async ({ page }) => {
  // With reduced motion the loop takes about eight seconds.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/2026/");
  await chapter(page, "agents");
  await page.getByRole("button", { name: "Run the agent" }).click();
  await expect(page.locator("#log")).toHaveText("Three strawberries, three times round the loop.", { timeout: 20_000 });

  await chapter(page, "tables");
  const met = async () => Number((await page.locator("#met").textContent())!.match(/met (\d+)/)![1]);
  const first = await met();
  await page.getByRole("button", { name: "Next round" }).click();
  expect(await met()).toBeGreaterThan(first);
});

test("the story in 3D: the arrow leads through it and a photo opens", async ({ page }) => {
  const errors = watchConsole(page);
  await page.addInitScript(() => Object.assign(window, { force3d: true }));
  await page.goto("/2026/");
  await expect(page.locator("html")).toHaveClass(/is-3d/, { timeout: 15_000 });
  await expect(page.locator("#scene")).toBeVisible();
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect(page.locator('.steps a[href="#kickoff"]')).toHaveAttribute("aria-current", "step");
  await page.locator("#kickoff .prints a").first().click();
  await expect(page.locator("#viewer img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#viewer")).not.toBeVisible();
  // From the keyboard, the arrow takes the focus along.
  await page.locator("#next").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#build-day h2")).toBeFocused();
  await chapter(page, "card");
  await saveCard(page);
  expect(errors).toEqual([]);
});

// A phone's address bar makes the window shorter than 100lvh while it shows, and
// taller than 100svh once it is gone. A test browser has no such bar, so these
// two change the stylesheet to match.
const BAR = 84;
async function withBar(page: Page, unit: string, height: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => Object.assign(window, { force3d: true }));
  await page.route(/\.css$/, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll(unit, height) });
  });
}

test("the story in 3D stands in the same place while a phone's address bar shows", async ({ context }) => {
  const size = { width: 390, height: 664 };
  /** Pictures of the scene alone, with the canvas this tall. */
  async function scenes(canvas: string) {
    const page = await context.newPage();
    await page.setViewportSize(size);
    await withBar(page, "100lvh", canvas);
    await page.goto("/2026/");
    await expect(page.locator("html")).toHaveClass(/is-3d/, { timeout: 15_000 });
    const tall = await page.locator("#scene").evaluate((scene) => scene.clientHeight);
    const pictures: Buffer[] = [];
    for (const id of ["kickoff", "agents", "tables", "next-year"]) {
      await chapter(page, id);
      await expect(page.locator(`.steps a[href="#${id}"]`)).toHaveAttribute("aria-current", "step");
      await page.waitForTimeout(700);
      // The words are in the same place anyway, and the seats at the tables are drawn by lot.
      const words = (opacity: string) => page.locator(".chapter").evaluateAll((all, to) => all.forEach((one) => ((one as HTMLElement).style.opacity = to)), opacity);
      await words("0");
      await expect(page.locator(`#${id}`)).toHaveCSS("opacity", "0");
      pictures.push(await sharp(await page.screenshot()).resize(98, 166).greyscale().raw().toBuffer());
      await words("");
    }
    await page.close();
    return { tall, pictures };
  }
  const plain = await scenes("100vh");
  const behind = await scenes(`calc(100vh + ${BAR}px)`);
  expect([plain.tall, behind.tall]).toEqual([size.height, size.height + BAR]);
  const apart = plain.pictures.map((picture, n) => picture.reduce((sum, level, i) => sum + Math.abs(level - behind.pictures[n][i]), 0) / picture.length);
  expect(Math.max(...apart), `how far apart: ${apart.map((n) => n.toFixed(1)).join(", ")}`).toBeLessThan(3);
});

test("the story's sound button and arrow stay in the last chapter once a phone's address bar is gone", async ({ page }) => {
  await withBar(page, "100svh", `calc(100vh - ${BAR}px)`);
  await page.goto("/2026/");
  await chapter(page, "next-year");
  await expect(page.locator('.steps a[href="#next-year"]')).toHaveAttribute("aria-current", "step");
  await expect(page.locator("#sound")).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to the start" })).toBeVisible();
});

test("without JavaScript the story is still a page to read", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/2026/");
  await expect(page.getByRole("heading", { name: "It started with cookies" })).toBeVisible();
  await expect(page.locator("#begin, #run, #card")).toHaveCount(3);
  for (const id of ["#begin", "#run", "#card", "#sound", "#next"]) await expect(page.locator(id)).toBeHidden();
  await page.close();
});

test("the build day climb: finishing a stop moves Clawd, opens the next one and is remembered", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/build/");
  const climb = page.locator("[data-climb]");
  const step = (n: number) => page.locator(`[data-step="${n}"]`);
  await expect(step(1)).toHaveAttribute("open", "");
  await expect(step(2)).not.toHaveAttribute("open", "");
  const start = await climb.locator("[data-clawd]").getAttribute("transform");

  await step(1).getByRole("button", { name: "Done, climb on" }).click();
  await expect(climb).toContainText("Kloof Nek");
  await expect(climb.locator("[data-clawd]")).not.toHaveAttribute("transform", start!);
  await expect(step(1)).not.toHaveAttribute("open", "");
  await expect(step(2)).toHaveAttribute("open", "");
  // The stop that opened is in view, clear of the bar or the mountain above it.
  await expect(step(2).locator("summary")).toBeFocused();
  const top = (await step(2).locator("summary").boundingBox())!.y;
  const above = await page.evaluate(() => {
    const strip = document.querySelector("aside.view")!.getBoundingClientRect();
    const header = document.querySelector(".site-header")!.getBoundingClientRect();
    return Math.max(header.bottom, strip.width >= innerWidth ? strip.bottom : 0);
  });
  expect(top).toBeGreaterThanOrEqual(above);

  await page.reload();
  await expect(climb).toContainText("Kloof Nek");
  await expect(step(2)).toHaveAttribute("open", "");
  for (const n of [2, 3, 4]) await step(n).getByRole("button", { name: "Done, climb on" }).click();
  await step(5).getByRole("button", { name: "I showed it" }).click();
  await expect(climb).toContainText("Maclear's Beacon");
  await expect(page.getByRole("heading", { name: "You made it to the top" })).toBeVisible();

  await page.getByRole("button", { name: "Clear my progress" }).click();
  await expect(climb).toContainText("Sea level");
  await expect(step(1)).toHaveAttribute("open", "");
});

test("the build day page shows the commands for the chosen computer, and copies them", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/build/");
  await page.getByRole("radio", { name: "Windows" }).check();
  await expect(page.locator(".system:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "Copy the install command for Windows" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("irm https://claude.ai/install.ps1 | iex");
  await page.reload();
  await expect(page.getByRole("radio", { name: "Windows" })).toBeChecked();
});

test("a pasted error finds its fix, and an unknown one becomes a question", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/build/");
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  const box = page.getByLabel("What does the screen say?");
  const open = page.locator("[data-fix]:visible");
  for (const [error, id] of [
    ["zsh: command not found: claude", "not-found"],
    ["bash: claude: command not found", "not-found"],
    ["'claude' is not recognized as an internal or external command", "not-found"],
    ["'irm' is not recognized as an internal or external command", "wrong-window"],
    ["The token '&&' is not a valid statement separator in this version.", "mac-command-on-windows"],
    ["A parameter cannot be found that matches parameter name 'fsSL'.", "mac-command-on-windows"],
    ["bash: line 1: syntax error near unexpected token `<'", "web-page"],
    ["OAuth error: Invalid code. Please make sure the full code was copied", "login-code"],
    ['API Error: 403 {"error":{"type":"forbidden","message":"Request not allowed"}}', "forbidden-login"],
    ["Credit balance is too low", "no-credit"],
    ["You've hit your session limit", "credits-on-plan"],
    ["my event credits don't show in the desktop app", "credits-on-plan"],
    ["Not logged in · Please run /login", "not-logged-in"],
    ["curl: (6) Could not resolve host: claude.ai", "network"],
    ["dyld: cannot load 'claude' (load command 0x80000034 is unknown)", "old-computer"],
    ["API Error: Repeated 529 Overloaded errors", "busy"],
  ]) {
    await box.fill(error);
    await expect(open, error).toHaveCount(1);
    await expect(open, error).toHaveAttribute("data-fix", id);
  }

  await box.fill("the kettle fell over, key sk-ant-api03-not_a_real-key");
  await expect(open).toHaveCount(0);
  await page.getByRole("button", { name: "Copy the question" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("the kettle fell over, key [key removed]");
  // What someone pastes never leaves the page. (The browser may fetch the icon late.)
  expect(requests.filter((url) => !url.endsWith("/favicon.svg"))).toEqual([]);

  await box.fill("");
  expect(await open.count()).toBeGreaterThan(10);
});

test("the starter prompts open in Claude Code and are short enough to", async ({ page }) => {
  await page.goto("/build/");
  const links = await page.locator('a[href^="claude-cli:"]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
  expect(links).toHaveLength(4);
  for (const link of links) {
    const url = new URL(link);
    expect(url.host).toBe("open");
    const prompt = url.searchParams.get("q")!;
    expect(prompt.length).toBeGreaterThan(100);
    expect(prompt.length).toBeLessThan(5000);
  }
});

test("without JavaScript every build day step is open to read", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/build/");
  for (const n of [1, 2, 3, 4, 5]) await expect(page.locator(`[data-step="${n}"] .body`)).toBeVisible();
  await expect(page.locator("[data-finish]").first()).toBeHidden();
  await context.close();
});

test("the demos page shows each demo with its picture, or says they are coming", async ({ page }) => {
  await page.goto("/demos/");
  const cards = page.locator("article.demo");
  if ((await cards.count()) === 0) return expect(page.locator(".empty")).toBeVisible();
  for (const card of await cards.all()) {
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(300);
    await expect(card.getByRole("link", { name: /^See the code/ })).toHaveAttribute("href", /^https:\/\/github\.com\/claude-community-cpt\/build-days\/tree\/main\/demos\/[a-z0-9-]+\/[a-z0-9-]+$/);
  }
});

test("a demo's README becomes plain words, and a bad link is dropped", () => {
  const readme = (link: string) => `---\ntitle: "Lunch planner"\nby: Thandi\ntrack: Everyday\nlink: ${link}\n---\n\nPlans **lunch** around\n[load-shedding](https://example.com) for my_family.\n\nMore.\n`;
  expect(readDemo(readme("https://thandi.github.io/lunch/"))).toEqual({
    title: "Lunch planner",
    by: "Thandi",
    track: "Everyday",
    idea: "Plans lunch around load-shedding for my_family.",
    link: "https://thandi.github.io/lunch/",
  });
  for (const bad of ["javascript:alert(1)", "http://example.com", "https://"]) expect(readDemo(readme(bad))!.link, bad).toBeUndefined();
  expect(readDemo("Just words")).toBeNull();
  expect(readDemo(readme("https://a.example").replace("Everyday", "Fun"))).toBeNull();
});

test("the build day page says up front where the event's credits work", async ({ page }) => {
  await page.goto("/build/");
  const choice = page.getByRole("region", { name: "First, choose how you'll use Claude" });
  await expect(choice).toContainText("don't work with a Claude.ai plan or in the Claude desktop app");
  // It has to come before the first stop, where people start installing things.
  expect(await choice.evaluate((el) => !!(el.compareDocumentPosition(document.querySelector("[data-step]")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});
