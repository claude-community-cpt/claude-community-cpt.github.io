// Cards and stickers lean towards the pointer, as if they were lying on a
// table and you pressed a corner. Give an element `data-tilt` with the most it
// may lean, in degrees; the CSS (".leans" in src/styles/global.css) does the
// turning. Only for a mouse or trackpad, and never with reduced motion.
const mouse = window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)");

let current: HTMLElement | null = null;
let box: DOMRect | undefined;

function flat() {
  current?.style.removeProperty("--lean-x");
  current?.style.removeProperty("--lean-y");
  current = null;
}

document.addEventListener(
  "pointermove",
  (event) => {
    if (event.pointerType !== "mouse" || !mouse.matches) return;
    const over = (event.target as Element).closest<HTMLElement>("[data-tilt]");
    if (over !== current) {
      flat();
      current = over;
      // Measured once on the way in, so a move costs no layout work.
      box = over?.getBoundingClientRect();
    }
    if (!current || !box) return;
    const most = Number(current.dataset.tilt) || 6;
    const x = Math.min(1, Math.max(-1, ((event.clientX - box.left) / box.width) * 2 - 1));
    const y = Math.min(1, Math.max(-1, ((event.clientY - box.top) / box.height) * 2 - 1));
    current.style.setProperty("--lean-x", `${(-y * most).toFixed(2)}deg`);
    current.style.setProperty("--lean-y", `${(x * most).toFixed(2)}deg`);
  },
  { passive: true },
);
document.addEventListener("scroll", flat, { passive: true });
document.documentElement.addEventListener("pointerleave", flat);

export {};
