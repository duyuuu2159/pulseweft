const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const w = require("../src/rhythm");

test("CLI renders WAV and MIDI without overwriting", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pulseweft-"));
  const src = path.join(tmp, "pattern.json"), wav = path.join(tmp, "beat.wav"), mid = path.join(tmp, "beat.mid");
  fs.writeFileSync(src, JSON.stringify(w.preset(0)));
  const render = (out) => cp.spawnSync(process.execPath, [path.join(__dirname, "../src/render.js"), src, out, "2"], {encoding: "utf8"});
  assert.equal(render(wav).status, 0);
  assert.ok(fs.statSync(wav).size > 40000);
  assert.equal(render(mid).status, 0);
  assert.ok(fs.statSync(mid).size > 80);
  assert.equal(render(wav).status, 2);
});

test("CLI rejects oversized or malformed input", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pulseweft-"));
  const src = path.join(tmp, "bad.json"), out = path.join(tmp, "out.wav");
  fs.writeFileSync(src, JSON.stringify({format: "pulseweft/1"}));
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, "../src/render.js"), src, out], {encoding: "utf8"});
  assert.equal(r.status, 2);
  assert.match(r.stderr, /pulseweft:/);
});
