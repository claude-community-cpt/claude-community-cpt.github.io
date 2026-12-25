// Draws the keepsake card: the visitor's events over a still of the 3D mountain.
// It is drawn in the visitor's own browser, and nothing they type is sent anywhere.
import { paint, type Thing } from "./models";
import type { Scene, Sky } from "./scene";

export interface CardEvent {
  id: string;
  short: string;
  prop: Thing;
}
interface CardWords {
  /** Null where there is no 3D: the card shows a big Clawd instead. */
  scene: Scene | null;
  /** The ids of the events the visitor came to. */
  went: string[];
  events: CardEvent[];
  name: string;
  sky: Sky;
}

export function drawCard({ scene, went, events, name, sky }: CardWords): HTMLCanvasElement {
  const W = 1080, H = 1350, EDGE = 72;
  const LOOK = {
    coral: { page: "#d97757", text: "#141413", ghost: "#b26349", stamp: "#faf9f5" },
    day: { page: "#faf9f5", text: "#141413", ghost: "#d5d4d1", stamp: "#d97757" },
    night: { page: "#1a1917", text: "#faf9f5", ghost: "#474643", stamp: "#d97757" },
  }[sky];
  const TITLES = ["Saving my seat for 2027", "I was there", "Came back for more", "A proper regular", "Part of the furniture", "Full house"];
  const card = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const c = card.getContext("2d")!;
  c.fillStyle = LOOK.page;
  c.fillRect(0, 0, W, H);
  if (scene) c.drawImage(scene.snapshot(W, H, sky), 0, 0);
  else {
    // Clawd and the dusk are nearly the same coral, so there he gets the ivory edge he has in 3D.
    const EDGES = [-8, 0, 8];
    if (sky === "coral") for (const x of EDGES) for (const y of EDGES) paint(c, "clawd", 390 + x, 800 + y, 300, LOOK.stamp);
    paint(c, "clawd", 390, 800, 300);
  }

  const display = '"Anthropic Serif Display", Lora, Georgia, serif', label = '"Anthropic Sans Display", Poppins, sans-serif', body = "Poppins, sans-serif";
  c.fillStyle = LOOK.text;
  c.textBaseline = "alphabetic";
  c.font = `600 27px ${label}`;
  if ("letterSpacing" in c) c.letterSpacing = "2.4px";
  c.fillText("CLAUDE COMMUNITY", EDGE, 104);
  if ("letterSpacing" in c) c.letterSpacing = "0px";
  c.textAlign = "right";
  c.font = `500 27px ${body}`;
  c.fillText("Cape Town 2026", W - EDGE, 104);
  c.textAlign = "left";

  /** Writes words as large as fits, on up to `most` lines. Returns where the next line may start. */
  function words(text: string, y: number, size: number, family: string, weight: number, most: number): number {
    for (let px = size; px > 40; px -= 4) {
      c.font = `${weight} ${px}px ${family}`;
      const lines = [""];
      for (const word of text.split(/\s+/)) {
        const longer = (lines.at(-1)! + " " + word).trim();
        if (c.measureText(longer).width <= W - EDGE * 2) lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      if (lines.length > most || lines.some((l) => c.measureText(l).width > W - EDGE * 2)) continue;
      if (lines.length === 2) {
        // Break where the two lines come out most even, so no word is left alone.
        const all = text.split(/\s+/), wide = (l: string[]) => c.measureText(l.join(" ")).width;
        const cut = all.map((_, i) => i).slice(1).sort((a, b) => Math.max(wide(all.slice(0, a)), wide(all.slice(a))) - Math.max(wide(all.slice(0, b)), wide(all.slice(b))))[0];
        lines[0] = all.slice(0, cut).join(" ");
        lines[1] = all.slice(cut).join(" ");
      }
      lines.forEach((l, i) => c.fillText(l, EDGE, y + px * 0.8 + i * px * 1.02));
      return y + lines.length * px * 1.02;
    }
    return y;
  }
  const who = name.trim();
  let y = 156;
  if (who) y = words(who, y, 58, label, 600, 1) + 14;
  y = words(TITLES[went.length], y, who ? 132 : 150, display, 300, 2) + 34;

  // One stamp for each event, inked in if they came.
  const size = 168, gap = (W - EDGE * 2 - size * events.length) / (events.length - 1);
  events.forEach((e, i) => {
    const x = EDGE + i * (size + gap), on = went.includes(e.id);
    c.save();
    c.translate(x + size / 2, y + size / 2);
    c.rotate(on ? [-0.07, 0.05, -0.04, 0.06, -0.05][i] : 0);
    if (on) {
      c.fillStyle = LOOK.stamp;
      c.beginPath(); c.arc(0, 0, size / 2, 0, 7); c.fill();
      c.strokeStyle = LOOK.page; c.lineWidth = 3; c.setLineDash([3, 8]);
      c.beginPath(); c.arc(0, 0, size / 2 - 9, 0, 7); c.stroke();
      paint(c, e.prop, -46, -46, 92);
    } else {
      c.strokeStyle = LOOK.ghost; c.lineWidth = 4; c.setLineDash([10, 10]);
      c.beginPath(); c.arc(0, 0, size / 2 - 3, 0, 7); c.stroke();
      paint(c, e.prop, -40, -40, 80, LOOK.ghost);
    }
    c.restore();
    c.fillStyle = LOOK.text;
    c.globalAlpha = on ? 1 : 0.6;
    c.textAlign = "center";
    c.font = `500 25px ${body}`;
    c.fillText(e.short, x + size / 2, y + size + 42);
    c.globalAlpha = 1;
    c.textAlign = "left";
  });

  // The foot of the card
  c.fillStyle = LOOK.page;
  c.fillRect(0, H - 92, W, 92);
  c.fillStyle = LOOK.text;
  c.font = `500 27px ${body}`;
  c.fillText("claudecapetown.com", EDGE, H - 36);
  c.textAlign = "right";
  c.fillText("See you in 2027", W - EDGE, H - 36);
  return card;
}
