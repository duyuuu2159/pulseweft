const test = require("node:test");
const assert = require("node:assert/strict");
const w = require("../src/rhythm");

test("presets validate, sort events, and render stereo audio", () => {
  for (let i = 0; i < w.presets.length; i++) {
    const data = w.preset(i), hits = w.events(data), audio = w.render(data);
    assert.equal(data.tracks.length, 6);
    assert.ok(hits.every((a, n) => n === 0 || a.tick >= hits[n - 1].tick));
    assert.equal(audio.left.length, audio.frames);
    assert.equal(audio.right.length, audio.frames);
    if (i !== w.presets.length - 1) assert.ok(audio.left.some(x => Math.abs(x) > 0));
    assert.equal(w.wav(data).slice(0, 4).toString(), "82,73,70,70");
  }
});

test("validation rejects unsafe, out of range, or incomplete projects", () => {
  assert.throws(() => w.validate(null), /pulseweft\/1/);
  assert.throws(() => w.validate({...w.preset(0), bpm: 201}), /Tempo/);
  assert.throws(() => w.validate({...w.preset(0), tracks: []}), /six tracks/);
  assert.throws(() => w.variation(w.preset(0), -1), /Seed/);
});

test("variation is deterministic and protects downbeat/backbeat", () => {
  const a = w.variation(w.preset(5), 42), b = w.variation(w.preset(5), 42);
  assert.deepEqual(a, b);
  assert.equal(a.tracks[0].steps[0], 3);
  assert.equal(a.tracks[1].steps[4], 3);
  assert.equal(a.tracks[1].steps[12], 3);
});

test("solo and mute are respected by event extraction", () => {
  const data = w.preset(0);
  data.tracks[0].mute = true;
  assert.ok(!w.events(data).some(x => x.voice === 0));
  data.tracks[1].solo = true;
  assert.ok(w.events(data).every(x => x.voice === 1));
});

test("MIDI has a valid header and end-of-track marker", () => {
  const bytes = w.midi(w.preset(0), 2);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "MThd");
  assert.equal(String.fromCharCode(...bytes.slice(14, 18)), "MTrk");
  assert.deepEqual([...bytes.slice(-3)], [255, 47, 0]);
});
