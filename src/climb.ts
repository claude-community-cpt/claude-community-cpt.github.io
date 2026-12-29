// The five stops of the build day climb: used by the page, the picture and the
// script, so they always agree. `at` is the length of trail walked to get there.

export const stops = [
  { id: "install", title: "Install Claude Code", place: "Kloof Nek", height: "230 m", when: "At home, 5 minutes" },
  { id: "account", title: "Make a Claude Platform account", place: "Lower cable station", height: "363 m", when: "At home, 5 minutes" },
  { id: "hello", title: "Load your credits and say hello", place: "Foot of Platteklip Gorge", height: "380 m", when: "On the day" },
  { id: "build", title: "Build something small", place: "Top of the gorge", height: "1,060 m", when: "On the day" },
  { id: "show", title: "Show it, then share it", place: "Maclear's Beacon", height: "1,086 m", when: "On the day" },
] as const;

/** Where the trail goes on the drawing, one leg to each stop. Real places, seen from the city. */
export const legs = [
  "M1080,284 C1050,268 1010,256 966,238",
  "C948,230 930,220 908,214",
  "C850,206 770,214 690,206",
  "L712,186 L676,166 L704,146 L672,126 L694,106 L668,80",
  "C600,77 540,81 484,79",
] as const;

/** Sea level, then each stop. */
export const points = [
  [1080, 284],
  [966, 238],
  [908, 214],
  [690, 206],
  [668, 80],
  [484, 79],
] as const;
