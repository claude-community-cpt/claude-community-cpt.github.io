// The build day page: remembers which stops are done, walks Clawd up the
// mountain, copies commands, and matches a pasted error to a known fix.
// Everything stays in the visitor's browser.
import { stops, legs } from "../climb";
import { fixes } from "../fixes";

const DONE = "cc-build-done";
const SYSTEM = "cc-build-system";

const find = <T extends Element>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector);
const all = <T extends Element>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function recall(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/* ---- The climb ---- */

const climb = find<HTMLElement>("[data-climb]")!;
const walker = find<SVGGElement>("[data-clawd]", climb)!;
const face = find<SVGImageElement>("[data-face]", climb)!;
const walked = find<SVGPathElement>("[data-walked]", climb)!;
const steps = all<HTMLDetailsElement>("[data-step]");
const again = find<HTMLElement>("[data-again]");

// How far along the trail each stop is. Sea level is 0.
const distances = [0, ...legs.map((_, i) => {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", legs.slice(0, i + 1).join(" "));
  return path.getTotalLength();
})];

const saved = (recall(DONE) ?? "").split(",");
const done = new Set<string>(stops.map((s) => s.id).filter((id) => saved.includes(id)));
const reached = () => stops.reduce((highest, stop, i) => (done.has(stop.id) ? i + 1 : highest), 0);

let here = distances[reached()];
let walk = 0;

function place(distance: number) {
  const point = walked.getPointAtLength(distance);
  const ahead = walked.getPointAtLength(distance + 1);
  const behind = walked.getPointAtLength(Math.max(0, distance - 1));
  walker.setAttribute("transform", `translate(${point.x} ${point.y})`);
  walked.setAttribute("stroke-dasharray", `${distance} 9999`);
  const lean = ahead.x - behind.x;
  if (Math.abs(lean) > 0.2) face.classList.toggle("faces-right", lean > 0);
  here = distance;
}

function walkTo(distance: number) {
  cancelAnimationFrame(walk);
  if (calm.matches) return place(distance);
  const from = here;
  const start = performance.now();
  const length = 700 + Math.abs(distance - from) * 5;
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / length);
    const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    place(from + (distance - from) * eased);
    if (t < 1) walk = requestAnimationFrame(step);
    // Going down turns him round. At rest he always faces the way up.
    else face.classList.remove("faces-right");
  };
  walk = requestAnimationFrame(step);
}

/** Puts the words, the ticks and the buttons in step with what is done. */
function show() {
  const at = reached();
  const stop = stops[at - 1];
  climb.dataset.done = String(at);
  find("[data-place]", climb)!.textContent = stop?.place ?? "Sea level";
  find("[data-height]", climb)!.textContent = stop?.height ?? "0 m";
  find("[data-count]", climb)!.textContent = done.size === 0 ? `${stops.length} stops to the top` : `${done.size} of ${stops.length} done`;
  steps.forEach((step, i) => {
    const isDone = done.has(stops[i].id);
    step.classList.toggle("is-done", isDone);
    find("[data-done-word]", step)!.textContent = isDone ? ", done" : "";
    const button = find<HTMLButtonElement>("[data-finish]", step)!;
    button.dataset.words ??= button.textContent ?? "";
    button.textContent = isDone ? "Not done yet" : button.dataset.words;
    button.classList.toggle("btn-primary", !isDone);
    button.classList.toggle("btn-outline", isDone);
    find(`[data-stop="${i + 1}"]`, climb)!.classList.toggle("is-done", isDone);
  });
  if (again) again.hidden = done.size === 0;
  find<HTMLElement>("[data-summit]")!.hidden = done.size < stops.length;
}

function change() {
  remember(DONE, [...done].join(","));
  show();
  walkTo(distances[reached()]);
}

steps.forEach((step, i) => {
  find("[data-finish]", step)!.addEventListener("click", () => {
    const { id, place: name, height } = stops[i];
    if (done.delete(id)) return change();
    done.add(id);
    change();
    find("[data-status]", climb)!.textContent = `Stop ${i + 1} done. You are at ${name}, ${height}.`;
    step.open = false;
    const next = steps.find((_, n) => !done.has(stops[n].id));
    if (next) next.open = true;
    const target = next ?? find<HTMLElement>("[data-summit]")!;
    find<HTMLElement>("summary", next ?? step)!.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: calm.matches ? "auto" : "smooth" });
  });
});

again?.addEventListener("click", (event) => {
  if (!(event.target as Element).closest("button")) return;
  done.clear();
  change();
  steps.forEach((step, i) => (step.open = i === 0));
  find<HTMLElement>("summary", steps[0])!.focus();
});

// Only the stop you are at starts open, or the one the address points to.
function openLinked() {
  const linked = steps.find((step) => `#${step.id}` === location.hash);
  if (linked) linked.open = true;
  return linked;
}
const current = steps.findIndex((_, i) => !done.has(stops[i].id));
steps.forEach((step, i) => (step.open = i === current));
if (openLinked()) openLinked()!.scrollIntoView();
window.addEventListener("hashchange", openLinked);

show();
place(here);
face.classList.remove("faces-right");

/* ---- Which computer ---- */

const systems = all<HTMLInputElement>('[name="system"]');
function guess() {
  const agent = navigator.userAgent;
  if (/windows/i.test(agent)) return "windows";
  if (/linux|cros/i.test(agent) && !/android/i.test(agent)) return "linux";
  return "mac";
}
const system = recall(SYSTEM) ?? guess();
for (const input of systems) {
  input.checked = input.value === system;
  input.addEventListener("change", () => remember(SYSTEM, input.value));
}

/* ---- Copy buttons ---- */

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, and pages shown inside another page.
    const box = document.createElement("textarea");
    box.value = text;
    box.className = "visually-hidden";
    document.body.append(box);
    box.select();
    const worked = document.execCommand("copy");
    box.remove();
    return worked;
  }
}

function copies(button: HTMLButtonElement, text: () => string) {
  const label = find("[data-label]", button)!;
  const words = label.textContent;
  let reset = 0;
  button.addEventListener("click", async () => {
    label.textContent = (await copy(text())) ? "Copied" : "Select it";
    button.focus({ preventScroll: true });
    window.clearTimeout(reset);
    reset = window.setTimeout(() => (label.textContent = words), 2000);
  });
}

for (const button of all<HTMLButtonElement>("[data-copy]")) {
  copies(button, () => find("[data-code]", button.closest("[data-command]")!)!.textContent!.trim());
}

/* ---- Stuck? ---- */

const box = find<HTMLTextAreaElement>("[data-error]")!;
const answer = find<HTMLElement>("[data-answer]")!;
const ask = find<HTMLElement>("[data-ask]")!;
const usual = answer.textContent!;

function look() {
  const text = box.value.trim();
  const fix = text && fixes.find((f) => f.match.test(text));
  // A few letters are too little to say that nothing fits.
  const unknown = !fix && text.length > 11;
  for (const item of all<HTMLDetailsElement>("[data-fix]")) {
    const isIt = !!fix && item.dataset.fix === fix.id;
    item.hidden = isIt ? false : !!fix || unknown;
    item.open = isIt;
  }
  ask.hidden = !unknown;
  const words = fix ? "This looks like it" : unknown ? "That's a new one" : usual;
  if (answer.textContent !== words) answer.textContent = words;
}
box.addEventListener("input", look);
look();

copies(find<HTMLButtonElement>("[data-ask-copy]")!, () => {
  const name = { mac: "a Mac", windows: "Windows", linux: "Linux" }[systems.find((s) => s.checked)?.value ?? "mac"];
  // A key pasted by mistake stays out of the question.
  const error = box.value.trim().replace(/sk-ant-[\w-]+/g, "[key removed]");
  return `I am setting up Claude Code on ${name} for a build day and I am new to this. This is what I see:\n\n${error}\n\nTell me in plain words what it means, then give me one step at a time to fix it and wait for me after each one. Please check the current Claude Code documentation at https://code.claude.com/docs first.`;
});
