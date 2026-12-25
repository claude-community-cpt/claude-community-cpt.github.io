// The 2026 story (src/pages/2026.astro): which chapter is showing, and what its
// buttons do. The 3D scene behind the words is fetched on its own and joins in
// when it is ready. Without it, each chapter keeps the flat colour of its sky
// and everything else still works.
import { drawCard, type CardEvent } from "./card";
import { paint, type Thing } from "./models";
import { createMusic } from "./music";
import type { Scene, Sky } from "./scene";
import { assignRound, type Person } from "./seating";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends Element>(what: string, inside: ParentNode = document) => [...inside.querySelectorAll<T>(what)];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const root = document.documentElement;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
// The words stand beside the scene on a wide window, and on a phone on its side. story.css uses the same test.
const beside = matchMedia("(min-width: 900px), (min-width: 640px) and (max-height: 480px)");

const chapters = all<HTMLElement>(".chapter");
const chapterOf = (id: string) => chapters.findIndex((c) => c.id === id);
const COVER = 0;
const AGENTS = chapterOf("agents");
const TABLES = chapterOf("tables");
const NUMBERS = chapterOf("numbers");
const CARD = chapterOf("card");
const LAST = chapters.length - 1;

const music = createMusic();
let scene: Scene | null = null;
let here = -1;

/* ---- Moving through the story ---- */

const steps = all<HTMLAnchorElement>(".steps a");
const bar = document.querySelector<HTMLElement>(".story-bar")!;
const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
const next = get<HTMLButtonElement>("next");
const viewer = get<HTMLDialogElement>("viewer");
const glide: ScrollBehavior = still ? "instant" : "smooth";

const goTo = (n: number) => chapters[Math.max(0, Math.min(LAST, n))].scrollIntoView({ behavior: glide });
/** Goes to a chapter and starts the keyboard and the screen reader there too. */
function open(n: number) {
  goTo(n);
  const title = chapters[n].querySelector<HTMLElement>("h1, h2")!;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
/** On to the next chapter, by way of the end of this one if it is taller than the screen. */
function forward(go: (n: number) => void = goTo) {
  const rest = chapters[here].getBoundingClientRect().bottom - innerHeight;
  if (rest > 40) scrollBy({ top: rest, behavior: glide });
  else go(here + 1);
}

steps.forEach((step, n) =>
  step.addEventListener("click", (event) => {
    event.preventDefault();
    open(n);
  }),
);
next.addEventListener("click", (event) => {
  // The arrow stands after every chapter in the page, so from the keyboard it takes the focus along.
  const go = event.detail === 0 ? open : goTo;
  if (here === LAST) go(COVER);
  else forward(go);
});

// Tabbing into a chapter brings the whole chapter into place, not just the control.
addEventListener("focusin", (event) => {
  const target = event.target as HTMLElement;
  const chapter = target.closest<HTMLElement>(".chapter");
  if (chapter && chapter.offsetHeight <= innerHeight + 4 && target.matches("a:focus-visible, button:focus-visible")) {
    chapter.scrollIntoView({ behavior: "instant" });
  }
});

addEventListener("keydown", (event) => {
  if (viewer.open || event.metaKey || event.ctrlKey || event.altKey) return;
  if ((event.target as HTMLElement).closest("input")) return;
  const down = ["ArrowRight", "ArrowDown", "PageDown"].includes(event.key);
  const up = ["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key);
  if (!down && !up) return;
  // The footer scrolls as usual, and so does a chapter taller than the screen.
  if (root.classList.contains("past") || (down && here === LAST)) return;
  if (/Up|Down/.test(event.key) && chapters[here].offsetHeight > innerHeight + 8) return;
  event.preventDefault();
  if (down) forward();
  else goTo(here - 1);
});

/** How far through the story the page is: 2.5 is halfway between the third chapter and the fourth. */
function along(): number {
  for (let i = 0; i <= LAST; i++) {
    const { offsetTop: top, offsetHeight: high } = chapters[i];
    if (scrollY >= top + high) continue;
    // A chapter taller than the screen holds still until its end comes into view.
    const spare = Math.max(0, high - innerHeight);
    return Math.min(LAST, i + Math.max(0, scrollY - top - spare) / (high - spare));
  }
  return LAST;
}

/** Tells the scene where the words are, so that its dots fade out behind them. */
function measure() {
  if (!scene) return;
  // Heights count up from the foot of the picture. On a phone that can be behind the browser's address bar.
  const floor = canvas.clientHeight;
  const hidden = Math.max(0, floor - innerHeight);
  const place = (part: string, n = here) => {
    const box = chapters[n].querySelector(part)!.getBoundingClientRect();
    const top = box.top + scrollY - chapters[n].offsetTop;
    return { right: box.right, top: floor - top, bottom: floor - top - box.height };
  };
  const words = place(".words");
  scene.state.hidden = hidden;
  scene.state.bands = chapters.map((c, n) => [c.querySelector(".low") ? place(".low", n).top : hidden, place(".words", n).bottom]);
  if (beside.matches) {
    const right = here === COVER ? 0 : here === CARD ? place(".low").right : words.right;
    scene.words(right, here === COVER ? words.bottom : 0);
    return;
  }
  let head = words.bottom - 6;
  if (here === TABLES) {
    head = place(".low").bottom;
    scene.state.room = head - hidden;
  }
  if (here === CARD) head = hidden + innerHeight * 0.22;
  scene.words(1e6, head, here === AGENTS || here === LAST ? place(".low").top : undefined);
}

const themeColour = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
let page = "";
/**
 * Gives the page behind the picture, and the browser's own bars, the colour of the sky.
 * It runs while the page scrolls, so it sets plain backgrounds: a CSS variable
 * on <html> would make the browser restyle everything on the page each time.
 */
function paintPage(colour: string) {
  if (colour === page) return;
  page = colour;
  root.style.backgroundColor = colour;
  themeColour.content = colour;
  paintBar();
}
/** Inside a chapter taller than the screen, the words run under the bar, so it needs a ground of its own. */
function paintBar() {
  // Not quite solid: a solid bar over the 3D picture can turn part of it black in Chrome.
  bar.style.backgroundColor = root.classList.contains("deep") ? `color-mix(in srgb, ${page} 96%, transparent)` : "";
}

function onScroll() {
  const at = along();
  scene?.go(at);
  chapters.forEach((chapter, i) => {
    const off = i < at ? at - i : (chapter.offsetTop - scrollY) / innerHeight;
    const seen = Math.max(0, Math.min(1, 1.55 - Math.max(0, off) * 2.6));
    for (const part of chapter.children) (part as HTMLElement).style.opacity = String(seen);
  });
  const now = Math.round(at);
  const chapter = chapters[now];
  const deep = chapter.offsetHeight > innerHeight + 8 && scrollY > chapter.offsetTop + 12;
  if (deep !== root.classList.contains("deep")) {
    root.classList.toggle("deep", deep);
    paintBar();
  }
  // On to the site's footer: the bar and the arrow make way. With a phone's address bar away, a chapter is shorter than the window.
  const last = chapters[LAST];
  root.classList.toggle("past", scrollY > last.offsetTop + Math.max(0, last.offsetHeight - innerHeight) + 24);
  if (now !== here) arrive(now);
  if (!scene) paintPage(getComputedStyle(chapter).backgroundColor);
}

function arrive(now: number) {
  here = now;
  root.dataset.sky = chapters[now].dataset.sky;
  steps.forEach((step, n) => {
    step.classList.toggle("done", n < now);
    if (n === now) step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  });
  next.classList.toggle("back", now === LAST);
  next.setAttribute("aria-label", now === LAST ? "Back to the start" : "Next chapter");
  music.level(now);
  scene?.showing(now === LAST);
  measure();
  if (now === NUMBERS) {
    countUp();
    // Draw the card just before it is needed, so the scroll into it stays smooth.
    setTimeout(() => void (card || makeCard()), 1700);
  }
  if (now === CARD && !card) void makeCard();
}

addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", () => {
  scene?.resize();
  measure();
  onScroll();
});

/* ---- Sound ---- */

const soundButton = get<HTMLButtonElement>("sound");
async function sound(on: boolean) {
  try {
    if (on) await music.start();
    else music.stop();
  } catch {
    // No sound to be had here: the button goes back to "off".
  }
  soundButton.textContent = music.on ? "Sound: on" : "Sound: off";
  soundButton.setAttribute("aria-pressed", String(music.on));
}
soundButton.addEventListener("click", () => void sound(!music.on));
get("begin").addEventListener("click", () => {
  void sound(true);
  goTo(1);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && music.on) void sound(false);
});

/* ---- Photos: a closer look ---- */

const photo = document.createElement("img");
viewer.prepend(photo);
for (const link of all<HTMLAnchorElement>(".prints a")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    photo.src = link.href;
    photo.alt = link.querySelector("img")!.alt;
    viewer.showModal();
  });
}
viewer.addEventListener("click", (event) => {
  if (event.target !== photo) viewer.close();
});

/* ---- The agent: a loop that really runs ---- */

type Goal = "signal" | "lion" | "devil";
const GOALS: Goal[] = ["signal", "lion", "devil"];
const NAMES = { signal: "Signal Hill", lion: "Lion's Head", devil: "Devil's Peak" };
const run = get<HTMLButtonElement>("run");
const log = get("log");
const loopSteps = all<HTMLElement>("#loop li");
let running = false;

async function runAgent() {
  if (running) return;
  running = true;
  run.setAttribute("aria-disabled", "true");
  const say = (n: number, text: string) => {
    loopSteps.forEach((step, i) => step.classList.toggle("on", i === n));
    log.textContent = text;
  };
  const beat = still ? 700 : 1100;
  let at: Goal | "roamwork" = "roamwork";
  let left = [...GOALS];
  scene?.berries(left);
  while (left.length) {
    const far = (goal: Goal) => scene?.distance(at, goal) ?? 0;
    say(0, `I can see ${["", "one strawberry", "two strawberries", "three strawberries"][left.length]}.`);
    await wait(beat);
    const goal = [...left].sort((a, b) => far(a) - far(b))[0];
    say(1, scene ? `${NAMES[goal]} is ${left.length > 1 ? "the closest, " : ""}${far(goal).toFixed(1)} km away.` : `${NAMES[goal]} is next.`);
    await wait(beat);
    say(2, `Off to ${NAMES[goal]}.`);
    scene?.errand(at, goal, 950);
    await wait(still ? 200 : 950);
    scene?.take(goal);
    music.pluck(3 - left.length);
    at = goal;
    left = left.filter((other) => other !== goal);
    await wait(250);
    say(3, left.length ? `Got it. ${left.length} to go, so round again.` : "Got it. None left, so the job is done.");
    await wait(beat);
  }
  scene?.errand(at, "roamwork", 1100);
  await wait(still ? 0 : 1100);
  say(-1, "Three strawberries, three times round the loop.");
  run.textContent = "Run it again";
  run.removeAttribute("aria-disabled");
  running = false;
}
run.addEventListener("click", () => void runAgent());

/* ---- The tables: seated by the code that seated the room ---- */

const tables = all<SVGGElement>("[data-table]").map((table) => ({ x: Number(table.dataset.x), y: Number(table.dataset.y) }));
const guests = all<SVGGElement>("[data-guest]")
  .map((dot) => ({ id: dot.dataset.guest!, dot, history: [] as number[] }) satisfies Person & { dot: SVGGElement })
  .sort((a, b) => Number(a.id) - Number(b.id));
const [you, ...others] = guests;
const met = new Set<string>();
const shuffle = get<HTMLButtonElement>("shuffle");
let round = 0;
let seed = 1 + Math.floor(Math.random() * 900);

function seat() {
  if (round === 3) {
    round = 0;
    seed += 1;
    met.clear();
    for (const guest of guests) guest.history = [];
  }
  const seats = assignRound(guests, [1, 2, 3, 4], { seed: seed + round * 31, tries: 6, budgetMs: 60 });
  round += 1;
  for (const guest of guests) guest.history.push(seats[guest.id]);
  tables.forEach(({ x, y }, t) => {
    const group = guests.filter((guest) => seats[guest.id] === t + 1);
    group.forEach(({ dot }, k) => {
      const turn = (k / group.length) * Math.PI * 2 - Math.PI / 2 + t;
      dot.style.transform = `translate(${(x + Math.cos(turn) * 47).toFixed(1)}px, ${(y + Math.sin(turn) * 47).toFixed(1)}px)`;
    });
  });
  for (const { id, dot } of others) {
    if (seats[id] === seats[you.id]) met.add(id);
    dot.classList.toggle("met", met.has(id));
  }
  get("met").textContent = `Round ${round} of 3. You have met ${met.size} of ${others.length}.`;
  shuffle.textContent = round === 3 ? "Start again" : "Next round";
}
shuffle.addEventListener("click", () => {
  seat();
  music.pluck(round);
  scene?.jump();
});
seat();

/* ---- The numbers count up once ---- */

let counted = false;
function countUp() {
  if (counted || still) return;
  counted = true;
  const start = performance.now();
  const parts = all<HTMLElement>("[data-count]");
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, now - start) / 1300);
    for (const part of parts) part.textContent = String(Math.round(Number(part.dataset.count) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---- The card ---- */

const picks = all<HTMLInputElement>("#picks input");
const events: CardEvent[] = picks.map((pick) => ({ id: pick.value, short: pick.dataset.short!, prop: pick.dataset.prop as Thing }));
picks.forEach((pick, i) => {
  const icon = pick.parentElement!.querySelector("canvas")!;
  paint(icon.getContext("2d")!, events[i].prop, 0, 0, icon.width);
});

const picture = document.createElement("img");
picture.width = 1080;
picture.height = 1350;
picture.alt = "Your card";
let card: HTMLCanvasElement | null = null;
let waiting = 0; // the visitor changed something, and the card is about to be drawn again

async function makeCard(): Promise<HTMLCanvasElement> {
  clearTimeout(waiting);
  waiting = 0;
  // A canvas does not wait for a font by itself.
  await Promise.allSettled(['300 80px "Anthropic Serif Display"', '600 40px "Anthropic Sans Display"', "500 27px Poppins"].map((font) => document.fonts.load(font)));
  const went = picks.filter((pick) => pick.checked).map((pick) => pick.value);
  const sky = document.querySelector<HTMLInputElement>('input[name="sky"]:checked')!.value as Sky;
  card = drawCard({ scene, went, events, name: get<HTMLInputElement>("name").value, sky });
  // A picture made of data, not a blob address: the security policy allows it, and a phone can save it with a long press.
  picture.src = card.toDataURL("image/png");
  picture.alt = `Your card: Cape Town 2026, ${went.length} of ${events.length} events`;
  if (!picture.isConnected) get("picture").append(picture);
  return card;
}
get("card").addEventListener("input", () => {
  clearTimeout(waiting);
  waiting = window.setTimeout(() => void makeCard(), 160);
});

const note = get("save-note");
get("save").addEventListener("click", async () => {
  // Never save a card that is a keystroke behind.
  const latest = card && !waiting ? card : await makeCard();
  const file = await new Promise<Blob | null>((done) => latest.toBlob(done, "image/png"));
  if (!file) {
    note.textContent = "That did not work. Press and hold the card, or right-click it, to save it.";
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "claude-cape-town-2026.png";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  // The browser does not say whether the visitor kept the file, so neither do we.
  note.textContent = "Look in your downloads. Not there? Press and hold the card, or right-click it.";
});

/* ---- Touching the scene: drag to turn it, tap to make something happen ---- */

const drag = { on: false, x: 0, y: 0, moved: 0 };
addEventListener("pointerdown", (event) => {
  if ((event.target as Element).closest("a, button, input, label, fieldset, dialog, footer, .picture")) return;
  Object.assign(drag, { on: true, x: event.clientX, y: event.clientY, moved: 0 });
});
addEventListener("pointermove", (event) => {
  if (!drag.on) return;
  const dx = event.clientX - drag.x;
  drag.moved += Math.abs(dx) + Math.abs(event.clientY - drag.y);
  if (drag.moved > 8) {
    scene?.hold(true);
    scene?.turn(dx);
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
});
function letGo(event: PointerEvent) {
  if (drag.on && drag.moved <= 8 && event.type === "pointerup") {
    const what = scene?.tap(event.clientX, event.clientY);
    if (what && what !== "rocket") music.pluck(Math.floor(Math.random() * 5));
  }
  drag.on = false;
  scene?.hold(false);
}
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);

/* ---- The 3D scene ---- */

async function wake() {
  // Unlike the home page's mountain this is fetched on a data-saving line too:
  // it is what the page is for, and smaller than one photo.
  const { createScene } = await import("./scene");
  // `force3d` is set by tests/site.spec.ts, whose computer may have no graphics chip.
  const made = await createScene(canvas, { still, force: "force3d" in window });
  if (!made) return;
  scene = made;
  made.state.onBang = () => music.bang();
  made.berries(GOALS);
  // Start where the page already is, without flying there.
  made.state.want = made.state.at = made.state.paint = along();
  measure();
  onScroll();
  made.showing(here === LAST);
  // A card drawn before the scene was ready has no mountain on it yet.
  if (card || here === CARD) void makeCard();
  void document.fonts.ready.then(measure);
  const loop = (now: number) => {
    if (scene !== made) return;
    const sky = made.frame(now);
    if (sky) {
      const [r, g, b] = sky.map((n) => Math.round(n * 255));
      paintPage(`rgb(${r} ${g} ${b})`);
      root.classList.add("is-3d");
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
function sleep() {
  scene = null;
  root.classList.remove("is-3d");
  onScroll();
}
// A phone can take the graphics away while the page is in the background. The
// flat pages stand in, and the scene is built again if the graphics come back.
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  sleep();
});
const start = () => void wake().catch((error) => {
  console.error(error);
  sleep();
});
canvas.addEventListener("webglcontextrestored", start);

onScroll();
start();
