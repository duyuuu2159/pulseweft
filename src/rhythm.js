/* Same code runs without a bundler on file:// and in Node. */
(function (root, make) {
  const api = make();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Weft = api;
})(globalThis, function () {
  "use strict";
  const RATE = 44100;
  const VOICES = [
    ["Kick", 36, 0, 92], ["Snare", 38, -8, 78], ["Clap", 39, 15, 64],
    ["Hat", 42, 28, 60], ["Shaker", 70, -36, 49], ["Tom", 45, 4, 76]
  ].map(([name, note, pan, volume]) => Object.freeze({ name, note, pan, volume }));
  Object.freeze(VOICES);

  const PRESETS = [
    ["Night Train", 108, 56, "3000002030000030 0000300000003020 0000200000002000 0021002100210021 1001101010011020 0000000100020002"],
    ["Sun Dial", 122, 50, "3000300030003000 0000200000003000 0000300000012000 1020102010201020 0101010101010112 0000000000200002"],
    ["Pocket Radio", 88, 62, "3001000300200020 0000300100003000 0000100000002000 2010201020102012 0101001001010000 0000000200000021"],
    ["Tide Pools", 96, 54, "3000002000300000 0000000030000010 0002000000020000 0020002000100020 2010012010012010 0000020000000102"],
    ["After Image", 152, 51, "3000001000200300 0000300100003001 0000000000002000 2121212121212133 0100001001000010 0000000000030002"],
    ["Blank", 110, 50, Array(6).fill("0".repeat(16)).join(" ")]
  ];
  const check = (ok, msg) => { if (!ok) throw new TypeError(msg); };
  function integer(value, lo, hi, field) {
    check(Number.isInteger(value) && value >= lo && value <= hi,
      field + " must be an integer between " + lo + " and " + hi);
    return value;
  }
  function validate(data) {
    check(data && data.format === "pulseweft/1", "Expected a pulseweft/1 project");
    check(typeof data.name === "string" && data.name.trim() &&
      data.name.length <= 64 && !/[\x00-\x1f\x7f]/.test(data.name), "Invalid project name");
    check(Array.isArray(data.tracks) && data.tracks.length === VOICES.length, "Expected six tracks");
    return {
      format: "pulseweft/1", name: data.name.trim(),
      bpm: integer(data.bpm, 50, 200, "Tempo"),
      swing: integer(data.swing, 50, 75, "Swing"),
      tracks: Array.from(data.tracks, (track, i) => {
        check(track && typeof track.mute === "boolean" && typeof track.solo === "boolean", "Invalid switches");
        check(Array.isArray(track.steps) && track.steps.length === 16, "Expected 16 steps");
        return {
          volume: integer(track.volume, 0, 100, "Volume"),
          pan: integer(track.pan, -100, 100, "Pan"),
          mute: track.mute, solo: track.solo,
          steps: Array.from(track.steps, step => integer(step, 0, 3, VOICES[i].name + " intensity"))
        };
      })
    };
  }
  function preset(index = 0) {
    const [name, bpm, swing, pattern] = PRESETS[integer(index, 0, PRESETS.length - 1, "Preset")];
    return validate({
      name, format: "pulseweft/1", bpm, swing,
      tracks: pattern.split(" ").map((str, i) => ({
        mute: false, solo: false, volume: VOICES[i].volume, pan: VOICES[i].pan,
        steps: [...str].map(Number)
      }))
    });
  }
  function random(seed) {
    let x = seed >>> 0;
    return () => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return x / 4294967296;
    };
  }
  // Keep the downbeat and backbeat in every variation. Euclidean distribution
  // spaces the remaining pulses as evenly as possible; accents follow rotation.
  function variation(input, seed) {
    const data = validate(input);
    const rng = random(integer(seed, 0, 0xffffffff, "Seed"));
    data.tracks.forEach((t, i) => {
      const hits = [3, 2, 1, 6, 4, 1][i] + Math.floor(rng() * [3, 2, 3, 7, 6, 4][i]);
      const shift = [0, 4, 4, 2, 1, 7][i] + (i > 3 ? Math.floor(rng() * 5) : 0);
      t.steps = Array.from({length: 16}, (_, j) => {
        const rotated = (j - shift + 16) % 16;
        if (i === 1 && (j === 4 || j === 12)) return 3;
        if (i === 0 && j === 0) return 3;
        if ((rotated * hits) % 16 >= hits) return 0;
        return rotated % 4 === 0 ? 3 : rng() < 0.45 ? 1 : 2;
      });
    });
    data.name = "Variation " + seed.toString(16).padStart(8, "0").toUpperCase();
    return data;
  }
  function enabled(data, t) {
    return !t.mute && (t.solo || !data.tracks.some(a => a.solo)) && t.volume > 0;
  }
  function ticks(step, swing) {
    return Math.floor(step / 2) * 240 + (step % 2) * Math.round(240 * swing / 100);
  }
  function events(data) {
    const result = [];
    data.tracks.forEach((t, voice) => {
      if (!enabled(data, t)) return;
      t.steps.forEach((level, step) => {
        if (level) result.push({
          tick: ticks(step, data.swing), voice, step, pan: t.pan,
          gain: [0, .38, .72, 1][level] * t.volume / 100
        });
      });
    });
    return result.sort((a, b) => a.tick - b.tick || a.voice - b.voice);
  }

  // Pure synthesis: short pitch sweeps, band-limited envelopes and seeded noise.
  // The cache is private, so no caller can change a voice for the next render.
  const cache = new Map();
  function drum(voice) {
    if (cache.has(voice)) return cache.get(voice);
    const rnd = random(979 + voice * 93);
    const length = [.52, .31, .24, .115, .17, .46][voice];
    const sound = new Float32Array(Math.round(length * RATE));
    let previous = 0, low = 0;
    const tau = 2 * Math.PI;
    for (let i = 0; i < sound.length; i++) {
      const t = i / RATE;
      const n = rnd() * 2 - 1;
      const high = (n - previous) * .6;
      low += .36 * (n - low);
      previous = n;
      let x;
      switch (voice) {
        case 0:
          x = 1.22 * Math.sin(tau * (49 * t + 2.9 * (1 - Math.exp(-54*t)))) * Math.exp(-9*t)
            + n * .19 * Math.exp(-430*t); break;
        case 1:
          x = .7 * Math.sin(tau * (187*t + .58 * (1 - Math.exp(-90*t)))) * Math.exp(-32*t)
            + (n - low) * 1.12 * Math.exp(-16*t); break;
        case 2: {
          const burst = t < .033 ? (t % .011) * 6 : t - .033;
          x = .87 * (n - .7 * low) * Math.exp(-22 * burst); break;
        }
        case 3:
          x = (high * .95 + .11 * Math.sin(tau * 7674 * t)) * Math.exp(-45*t); break;
        case 4:
          x = high * .92 * (1 - Math.exp(-180*t)) * Math.exp(-29*t); break;
        case 5:
          x = Math.sin(tau * (104*t + 1.78*(1-Math.exp(-48*t)))) * Math.exp(-12*t)
            + n * .07 * Math.exp(-85*t); break;
      }
      sound[i] = x * Math.min(1, i / 16, (sound.length - i - 1) / 128);
    }
    cache.set(voice, sound);
    return sound;
  }
  function render(input) {
    const data = validate(input);
    const frames = Math.round(RATE * 240 / data.bpm);
    const left = new Float32Array(frames), right = new Float32Array(frames);
    for (const hit of events(data)) {
      const offset = Math.round(hit.tick / 1920 * frames);
      const angle = (hit.pan + 100) * Math.PI / 400;
      const l = hit.gain * Math.cos(angle), r = hit.gain * Math.sin(angle);
      const voice = drum(hit.voice);
      for (let i = 0; i < voice.length; i++) {
        const j = (offset + i) % frames; // include the previous bar's decay
        left[j] += voice[i] * l;
        right[j] += voice[i] * r;
      }
    }
    for (let i = 0; i < frames; i++) {
      left[i] = Math.tanh(left[i] * 1.38) * .96;
      right[i] = Math.tanh(right[i] * 1.38) * .96;
    }
    return { left, right, rate: RATE, frames };
  }
  function wav(input, bars = 1) {
    integer(bars, 1, 16, "Bars");
    const {left, right, rate, frames} = render(input);
    const size = frames * 4 * bars;
    const bytes = new Uint8Array(44 + size);
    const view = new DataView(bytes.buffer);
    function tag(pos, str) { for (const c of str) bytes[pos++] = c.charCodeAt(0); }
    function u32(pos, x) { view.setUint32(pos, x, true); }
    function u16(pos, x) { view.setUint16(pos, x, true); }
    tag(0, "RIFF"); u32(4, size + 36); tag(8, "WAVE"); tag(12, "fmt ");
    u32(16, 16); u16(20, 1); u16(22, 2); u32(24, rate);
    u32(28, rate * 4); u16(32, 4); u16(34, 16); tag(36, "data"); u32(40, size);
    for (let i = 0; i < frames; i++) {
      view.setInt16(44 + i*4, Math.round(left[i] * 32767), true);
      view.setInt16(46 + i*4, Math.round(right[i] * 32767), true);
    }
    for (let i = 1; i < bars; i++) bytes.copyWithin(44 + i*frames*4, 44, 44 + frames*4);
    return bytes;
  }
  function vlq(number) {
    const out = [number & 127];
    while ((number >>= 7) > 0) out.unshift(128 | (number & 127));
    return out;
  }
  function midi(input, bars = 1) {
    const data = validate(input);
    integer(bars, 1, 16, "Bars");
    const micros = Math.round(60000000 / data.bpm);
    const tr = [0, 255, 81, 3, micros >> 16, (micros >> 8) & 255, micros & 255,
      0, 255, 88, 4, 4, 2, 24, 8];
    const notes = [];
    for (const hit of events(data)) {
      const note = VOICES[hit.voice].note;
      notes.push([hit.tick, 0x99, note, Math.max(1, Math.round(hit.gain * 127))],
        [hit.tick + 36, 0x89, note, 0]);
    }
    notes.sort((a,b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    let previous = 0;
    for (let bar = 0; bar < bars; bar++) {
      for (const [tick, ...msg] of notes) {
        const abs = tick + 1920 * bar;
        tr.push(...vlq(abs - previous), ...msg);
        previous = abs;
      }
    }
    tr.push(...vlq(1920 * bars - previous), 255, 47, 0);
    const n = tr.length;
    return Uint8Array.from([77,84,104,100, 0,0,0,6, 0,0, 0,1, 1,224, 77,84,114,107,
      n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255, ...tr]);
  }
  return Object.freeze({ RATE, VOICES, presets: Object.freeze(PRESETS.map(p => p[0])),
    validate, preset, variation, ticks, enabled, events, render, wav, midi });
});
