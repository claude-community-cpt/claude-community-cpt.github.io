// Points out the wallpaper size that suits the screen the page is open on.
// Every size stays on offer; without this script none is singled out.
const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-size]")];
const note = document.querySelector<HTMLElement>("[data-fit-note]");

const touch = window.matchMedia("(pointer: coarse)").matches;
const { width, height } = window.screen;
// Phones and tablets are held upright, whichever way up they are now.
const shape = touch ? Math.min(width, height) / Math.max(width, height) : width / height;

/** How far a size is from this screen's shape. 0 is the same shape. */
function gap(size: string) {
  const [w = 1, h = 1] = size.split("x").map(Number);
  return Math.abs(Math.log(w / h / shape));
}

let sizes = [...new Set(links.map((link) => link.dataset.size!))];
// The two phone sizes are nearly the same shape, so go by the phone.
const other = /iPhone/.test(navigator.userAgent) ? "1440x3200" : "1290x2796";
sizes = sizes.filter((size) => size !== other);
const best = sizes.sort((a, b) => gap(a) - gap(b))[0];

for (const link of links) {
  if (link.dataset.size !== best) continue;
  link.dataset.fit = "";
  link.querySelector(".visually-hidden:last-child")?.append(", the best fit for this screen");
}
if (note && best) note.hidden = false;
