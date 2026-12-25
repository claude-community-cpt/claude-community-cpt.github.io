// A small tune made in the browser: marimba, bass and shaker, with a whistle on
// top at the end. More players join as the year goes on. Nothing is downloaded.
export function createMusic() {
  const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  let ctx: AudioContext, out: GainNode, hush: AudioBuffer;
  let timer = 0, bar = 0, nextBar = 0, level = 0;
  const BEAT = 60 / 112, BAR = BEAT * 4;
  const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
  // F, B flat, F over C, C: the four chords of Cape jazz.
  const CHORDS = [
    { bass: 41, notes: [65, 69, 72, 77] },
    { bass: 46, notes: [65, 70, 74, 77] },
    { bass: 48, notes: [65, 69, 72, 77] },
    { bass: 48, notes: [64, 67, 70, 76] },
  ];
  const TUNE = [
    [[0, 77], [1.5, 76], [2, 74], [3, 72]], [[0, 74], [1.5, 77], [2.5, 74]],
    [[0, 72], [1, 74], [2, 77], [3, 81]], [[0, 79], [1.5, 76], [3, 72]],
    [[0, 81], [1.5, 79], [2, 77], [3, 74]], [[0, 77], [1.5, 74], [2.5, 70]],
    [[0, 69], [1, 72], [2, 77], [3, 76]], [[0, 77]],
  ];

  function hit(at: number, note: number, volume: number, long = 0.55) {
    // A wooden bar: the note, and a short ring two octaves up.
    for (const [times, loud, fade] of [[1, 1, long], [3.95, 0.28, 0.09]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz(note) * times;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(volume * loud, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + fade);
      o.connect(g).connect(out);
      o.start(at); o.stop(at + fade + 0.02);
    }
  }
  function bass(at: number, note: number, long: number) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle"; o.frequency.value = hz(note);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.3, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(out);
    o.start(at); o.stop(at + long + 0.02);
  }
  function noise(at: number, volume: number, long: number, tone: number, type: BiquadFilterType = "highpass") {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hush; f.type = type; f.frequency.value = tone;
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5); s.stop(at + long + 0.02);
  }
  function whistle(at: number, note: number, long: number) {
    const o = ctx.createOscillator(), g = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain();
    o.frequency.setValueAtTime(hz(note + 12) * 0.97, at);
    o.frequency.linearRampToValueAtTime(hz(note + 12), at + 0.05);
    sway.frequency.value = 5.5; depth.gain.value = 7;
    sway.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.075, at + 0.04);
    g.gain.setValueAtTime(0.075, at + long * 0.7);
    g.gain.linearRampToValueAtTime(0, at + long);
    o.connect(g).connect(out);
    o.start(at); sway.start(at); o.stop(at + long + 0.02); sway.stop(at + long + 0.02);
  }

  function play(at: number) {
    const chord = CHORDS[bar % 4], [a, b, c, d] = chord.notes;
    const swing = 0.028;
    const step = (n: number) => at + n * (BEAT / 2) + (n % 2 ? swing : 0);
    [a, c, b, d, c, a, b, c].forEach((note, n) => hit(step(n), note, n % 4 === 0 ? 0.17 : 0.11));
    if (level >= 1) { bass(at, chord.bass, BEAT * 1.4); bass(step(3), chord.bass + 7, BEAT * 0.6); bass(at + BEAT * 2.5, chord.bass, BEAT); }
    if (level >= 2) for (let n = 0; n < 8; n++) noise(step(n), n % 2 ? 0.07 : 0.035, 0.05, 6500);
    if (level >= 3) { noise(at + BEAT, 0.09, 0.09, 1800, "bandpass"); noise(at + BEAT * 3, 0.09, 0.09, 1800, "bandpass"); }
    if (level >= 4) [d, null, null, c, null, d, null, null].forEach((note, n) => note && hit(step(n), note + 12, 0.06, 0.3));
    if (level >= 6) {
      const line = TUNE[bar % 8];
      line.forEach(([when, note], n) => whistle(at + when * BEAT, note, ((line[n + 1]?.[0] ?? 4) - when) * BEAT * 0.92));
    }
    bar++;
  }
  function open(context: AudioContext) {
    ctx = context;
    out = ctx.createGain();
    out.gain.value = 0.75;
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    hush = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hush.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  function tick() {
    if (ctx.state !== "running") return;
    if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.06;
    while (nextBar < ctx.currentTime + 0.5) {
      play(nextBar);
      nextBar += BAR;
    }
  }

  return {
    get on() {
      return timer > 0;
    },
    async start() {
      if (!Context || timer) return;
      // On an iPhone, asking for sound should work with the ring switch on silent too.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "playback";
      const context = new Context();
      await context.resume();
      // A second press while the first was still starting.
      if (timer) return void context.close();
      open(context);
      nextBar = 0;
      timer = window.setInterval(tick, 120);
      tick();
    },
    stop() {
      if (!timer) return;
      window.clearInterval(timer);
      timer = 0;
      void ctx.close();
    },
    /** How far through the year the story is: more players join as it goes on. */
    level(n: number) {
      level = n;
    },
    /** One note, for a tap. */
    pluck(n = 0) {
      if (timer) hit(ctx.currentTime + 0.01, [77, 81, 84, 86, 89][n % 5], 0.16);
    },
    /** A firework. */
    bang() {
      if (!timer) return;
      noise(ctx.currentTime, 0.16, 0.5, 420, "lowpass");
      noise(ctx.currentTime + 0.12, 0.03, 0.5, 5000);
    },
  };
}
