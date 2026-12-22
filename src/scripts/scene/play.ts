// The home page's scene: Clawd's walk along the beach, the strawberries, and
// what a click, a drag or a scroll does. It works on its own with the flat
// drawing in Scene.astro. Where the device has a graphics chip, the 3D view in
// world.ts is fetched after the page has loaded and takes over the drawing.
import type { Actor, World } from "./world";
import type { PixelArt } from "../../voxels";

type Berry = { el: HTMLElement; x: number; eaten: boolean; extra: boolean; born: number; gone: number };

const JUMP_MS = 560;
const DROP_MS = 620;
/** Moving less than this many pixels is a click, not a drag. */
const CLICK_SLACK = 7;

const media = (query: string) => window.matchMedia(query).matches;

function start(scene: HTMLElement) {
  const get = (name: string) => scene.querySelector<HTMLElement>(`[data-${name}]`)!;
  const ground = get("ground");
  const clawd = get("clawd");
  const creature = get("creature");
  const speech = get("say");
  const bubble = get("bubble");
  const canvas = get("canvas") as HTMLCanvasElement;
  const pause = get("pause") as HTMLButtonElement;

  const titleWords = document.querySelector("[data-words=title]");
  const rowWords = document.querySelector("[data-words=row]");

  // With "reduce motion" on, Clawd still strolls and eats, since a small slow
  // walk is the point of the scene, but nothing bobs, jumps, flips or bursts,
  // the 3D view holds still, and the stylesheet stops the sky's animations.
  const still = media("(prefers-reduced-motion: reduce)");
  const touch = media("(hover: none)");

  const berries: Berry[] = [...ground.querySelectorAll<HTMLElement>(".berry")].map((el) => ({
    el,
    x: Number(el.dataset.x),
    eaten: false,
    extra: false,
    born: -1e9,
    gone: 0,
  }));
  const place = (b: Berry) => (b.el.style.left = `${b.x}%`);
  berries.forEach(place);

  let world: World | null = null;
  let x = 4; // Clawd's position, percent of the ground width
  let dir = 1;
  let yaw = 0.5; // which way he faces in 3D: positive is to the right
  let stride = 0;
  let pauseUntil = 0;
  let last = performance.now();
  let jumpAt = -1;
  let flipAt = -1e9;
  let chompAt = -1e9;
  let eaten = 0;
  let quiet: number | undefined;

  function say(words: string, ms = 1500) {
    bubble.textContent = words;
    bubble.classList.add("is-on");
    window.clearTimeout(quiet);
    quiet = window.setTimeout(() => bubble.classList.remove("is-on"), ms);
  }

  function once(el: HTMLElement, animation: string) {
    el.classList.remove(animation);
    void el.offsetWidth; // restart the animation if it is already running
    el.classList.add(animation);
  }

  function jump(now: number, flip = false) {
    if (still) return;
    if (jumpAt < 0) jumpAt = now;
    if (flip) {
      flipAt = now;
      once(creature, "is-flipping");
    }
  }

  // A few crumbs fly out where a strawberry was eaten.
  function crumbs(at: number) {
    if (still) return;
    for (let i = 0; i < 7; i++) {
      const el = document.createElement("i");
      el.className = i % 3 === 0 ? "crumb crumb-leaf" : "crumb";
      el.style.left = `${at}%`;
      el.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 90)}px`);
      el.style.setProperty("--dy", `${Math.round(-24 - Math.random() * 56)}px`);
      el.addEventListener("animationend", () => el.remove());
      ground.append(el);
    }
  }

  const nearest = () => berries.filter((b) => !b.eaten).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];

  /** Moves Clawd on: towards the nearest strawberry, eating as he goes. */
  function walk(now: number, dt: number) {
    if (now <= pauseUntil) return;
    const target = nearest();
    if (!target) {
      // All eaten: the first four grow back, extras are cleared away.
      for (const b of berries.splice(0)) {
        if (b.extra) b.el.remove();
        else {
          b.eaten = false;
          b.born = now;
          b.el.classList.remove("is-eaten");
          berries.push(b);
        }
      }
      pauseUntil = now + 1600;
      return;
    }
    const gap = target.x - x;
    dir = gap >= 0 ? 1 : -1;
    // Clawd hurries for a strawberry somebody just dropped.
    const speed = target.extra ? 17 : 9;
    x += dir * speed * dt;
    stride += speed * dt;
    if (Math.abs(gap) >= 1.2) return;

    target.eaten = true;
    target.gone = now;
    target.el.classList.add("is-eaten");
    crumbs(target.x);
    chompAt = now;
    once(creature, "is-chomping");
    eaten += 1;
    pauseUntil = now + 900;
    if (eaten % 5 === 0) {
      jump(now, true);
      say("yum!");
    } else if (!nearest()) {
      say(touch ? "tap for more" : "click for more", 2200);
      pauseUntil = now + 2400;
    } else if (eaten % 2 === 0) {
      say("nom");
    }
  }

  // Sizes that only change with the window, measured once rather than every frame.
  const size = { ground: 0, left: 0, clawd: 0, tall: 0, clawdFoot: 0, berry: 0, berryFoot: 0 };
  function measure() {
    const groundBox = ground.getBoundingClientRect();
    const sceneBox = scene.getBoundingClientRect();
    size.ground = groundBox.width;
    size.left = groundBox.left - sceneBox.left;
    size.clawd = clawd.offsetWidth;
    size.tall = clawd.offsetHeight;
    size.clawdFoot = parseFloat(getComputedStyle(clawd).bottom);
    size.berry = berries[0].el.offsetHeight;
    size.berryFoot = parseFloat(getComputedStyle(berries[0].el).bottom);
    // The 3D sky keeps clear of the hero's words.
    const title = titleWords?.getBoundingClientRect();
    const row = rowWords?.getBoundingClientRect();
    world?.resize({
      titleRight: (title?.right ?? 0) - sceneBox.left,
      rowTop: (row?.top ?? sceneBox.top) - sceneBox.top,
      rowBottom: (row?.bottom ?? sceneBox.top) - sceneBox.top,
    });
  }

  function draw(now: number) {
    const left = (x / 100) * (size.ground - size.clawd);
    const walking = now >= pauseUntil;
    let lift = still || !walking || world ? 0 : Math.abs(Math.sin(now / 130)) * -4;
    if (jumpAt >= 0) {
      const t = (now - jumpAt) / JUMP_MS;
      if (t >= 1) jumpAt = -1;
      else lift = -Math.sin(Math.PI * t) * size.tall * (world ? 1.1 : 0.75);
    }
    // Only the outer boxes are moved here; turning, chomping and flipping
    // are CSS on the elements inside, so they happen in place.
    clawd.style.transform = `translate(${left}px, ${lift}px)`;
    clawd.dataset.facing = dir > 0 ? "right" : "left";
    speech.style.transform = `translate(${left + size.clawd / 2}px, ${lift}px)`;
    if (!world) return;

    const chomp = still ? 1 : (now - chompAt) / 500;
    const flip = (now - flipAt) / JUMP_MS;
    const you: Actor = {
      x: size.left + left + size.clawd / 2,
      y: size.clawdFoot - lift,
      size: size.tall * 0.86,
      yaw: yaw + (flip < 1 ? dir * flip * Math.PI * 2 : 0),
      stretch: chomp < 1 ? 1 + Math.sin(chomp * Math.PI * 2) * -0.13 : 1,
      step: walking && !still ? stride * 2.2 : 0,
    };
    const fruit = berries.map((b): Actor => {
      const fall = still ? 1 : Math.min(1, (now - b.born) / DROP_MS);
      const shrink = b.eaten ? Math.max(0, 1 - (now - b.gone) / 200) : 1;
      // Down from the sky, one small bounce, then a slow turn on the spot.
      const drop = b.extra ? (fall < 0.62 ? (1 - (fall / 0.62) ** 2) * 170 : Math.sin(((fall - 0.62) / 0.38) * Math.PI) * 16) : 0;
      return {
        x: size.left + (b.x / 100) * size.ground + size.berry * 0.46,
        y: size.berryFoot + drop,
        size: size.berry * shrink * (b.extra ? 1 : fall),
        yaw: still ? 0.4 : now / 1400 + b.x,
      };
    });
    world.render(now, { clawd: you, berries: fruit });
  }

  /* ---- The loop: it only runs while the scene can be seen ---- */

  let frame = 0;
  let visible = true;
  let paused = false;
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (world && !world.step(now)) return;
    const dt = Math.min(50, now - last) / 1000;
    last = now;
    walk(now, dt);
    yaw += (dir * 0.62 - yaw) * (still ? 1 : 1 - Math.exp(-7 * dt));
    draw(now);
  }
  function run() {
    cancelAnimationFrame(frame);
    if (!visible || paused) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  }).observe(scene);
  new ResizeObserver(() => {
    measure();
    if (paused) draw(performance.now());
  }).observe(scene);

  // The words can still move after that: their fonts arrive, and they rise into place.
  void document.fonts.ready.then(measure);
  for (const el of [rowWords, ...(rowWords?.children ?? [])]) el?.addEventListener("animationend", measure);

  // Anything that moves by itself for more than a few seconds needs a way to stop it.
  pause.hidden = false;
  pause.addEventListener("click", () => {
    paused = !paused;
    scene.classList.toggle("is-paused", paused);
    pause.textContent = paused ? "Play" : "Pause";
    run();
  });

  /* ---- Clicks and drags ---- */

  function poke(clientX: number, clientY: number) {
    if (paused) return;
    const box = ground.getBoundingClientRect();
    const body = creature.getBoundingClientRect();
    if (clientX > body.left - 8 && clientX < body.right + 8 && clientY > body.top - 8 && clientY < body.bottom + 8) {
      jump(performance.now(), true);
      say(["hey!", "boing", "wheee"][Math.floor(Math.random() * 3)]);
      return;
    }
    if (berries.filter((b) => b.extra && !b.eaten).length >= 8) return;
    const el = document.createElement("img");
    el.className = "berry is-dropped";
    el.src = ground.dataset.berry!;
    el.alt = "";
    el.width = 34;
    el.height = 37;
    const at = Math.max(2, Math.min(96, ((clientX - box.left) / box.width) * 100));
    const berry: Berry = { el, x: at, eaten: false, extra: true, born: performance.now(), gone: 0 };
    place(berry);
    ground.append(el);
    berries.push(berry);
  }

  let grip: { id: number; x: number; y: number; dragging: boolean } | null = null;
  scene.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("a, button")) return;
    grip = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  });
  scene.addEventListener("pointermove", (event) => {
    if (grip?.id === event.pointerId && world && !paused) {
      const [dx, dy] = [event.clientX - grip.x, event.clientY - grip.y];
      if (!grip.dragging && Math.hypot(dx, dy) > CLICK_SLACK) {
        grip.dragging = true;
        scene.setPointerCapture(event.pointerId);
        scene.classList.add("is-held");
        world.hold(true, performance.now());
      }
      if (grip.dragging) {
        // On a touch screen an up or down drag scrolls the page, as anywhere else.
        world.drag(dx, event.pointerType === "touch" ? 0 : dy, performance.now());
        Object.assign(grip, { x: event.clientX, y: event.clientY });
      }
      return;
    }
    // The view leans a little as the mouse moves over it.
    if (still || event.pointerType === "touch") return;
    const box = scene.getBoundingClientRect();
    const [mx, my] = [((event.clientX - box.left) / box.width - 0.5) * 2, ((event.clientY - box.top) / box.height - 0.5) * 2];
    scene.style.setProperty("--lean", mx.toFixed(3));
    world?.lean(mx, my);
  });
  const letGo = (event: PointerEvent) => {
    if (grip?.id !== event.pointerId) return;
    if (grip.dragging) {
      scene.classList.remove("is-held");
      world?.hold(false, performance.now());
    } else if (event.type === "pointerup") {
      poke(event.clientX, event.clientY);
    }
    grip = null;
  };
  scene.addEventListener("pointerup", letGo);
  scene.addEventListener("pointercancel", letGo);
  scene.addEventListener("pointerleave", () => {
    scene.style.setProperty("--lean", "0");
    world?.lean(0, 0);
  });

  creature.addEventListener("animationend", () => creature.classList.remove("is-chomping", "is-flipping"));

  measure();
  run();
  window.setTimeout(() => say(touch ? "tap to feed me" : "click to feed me", 2600), 4200);
  window.setTimeout(() => world && !grip && say("drag the mountain", 3000), 11000);

  /* ---- The 3D view ---- */

  async function lift() {
    const { createWorld } = await import("./world");
    const made = await createWorld({
      canvas,
      clawd: JSON.parse(canvas.dataset.clawdPixels!) as PixelArt,
      berry: JSON.parse(canvas.dataset.berryPixels!) as PixelArt,
      still,
      force: "force3d" in window, // set by tests/site.spec.ts, whose computer may have no graphics chip
    });
    if (!made) return;
    world = made;
    const scrolled = () => made.scroll(window.scrollY / Math.max(1, scene.offsetHeight));
    scrolled();
    window.addEventListener("scroll", scrolled, { passive: true });

    // The theme switch, and the system's own setting, change the colours.
    const repaint = () => {
      made.readColours();
      if (paused) draw(performance.now());
    };
    new MutationObserver(repaint).observe(document.documentElement, { attributeFilter: ["data-theme"] });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint);

    // If the device takes the graphics chip back, or was too slow and world.ts
    // gave it up, return to the drawing.
    canvas.addEventListener("webglcontextlost", () => {
      world = null;
      scene.classList.remove("is-3d");
    });
    measure();
    draw(performance.now());
    scene.classList.add("is-3d");
  }
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!saving) {
    // After the page itself is ready, so the 3D never delays the words.
    const soon = () => ("requestIdleCallback" in window ? requestIdleCallback(() => void safely(), { timeout: 1200 }) : setTimeout(safely, 200));
    const safely = () => lift().catch((error) => console.warn("Showing the flat scene:", error));
    if (document.readyState === "complete") soon();
    else window.addEventListener("load", soon, { once: true });
  }
}

const scene = document.querySelector<HTMLElement>("[data-scene]");
if (scene) start(scene);
