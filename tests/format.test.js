const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("../src/rhythm");

const readWave = (data,bars=1) => Buffer.from(W.wav(data,bars));
const blank = () => W.preset(W.presets.indexOf("Blank"));

test("validate strips unknown fields and makes an independent copy", () => {
  const a = W.preset();
  const copy = W.validate({...a, plugin: "not a recognized field"});
  copy.tracks[0].steps.fill(0);
  assert.equal(a.tracks[0].steps[0], 3);
  assert.equal("plugin" in copy, false);
  assert.equal(JSON.stringify(a), JSON.stringify(require("../examples/night-train.json")));
});

test("invalid and sparse data do not silently turn into audio", () => {
  for (const f of [v=>v.tracks.length--, v=>delete v.tracks[1],
    v=>v.tracks[0].steps[7]=1.5, v=>delete v.tracks[0].steps[2],
    v=>v.tracks[0].pan=101, v=>v.tracks[0].volume=-1,
    v=>v.tracks[4].mute="false", v=>v.name="\n", v=>v.swing=76]) {
    const p=W.preset();f(p);
    assert.throws(()=>W.validate(p), TypeError);
  }
  for (const count of [0,0.1,null,17,Infinity,"2"]) {
    assert.throws(()=>W.midi(blank(),count));
    assert.throws(()=>W.wav(blank(),count));
  }
});

test("stereo 16-bit PCM header and repeats are sample-exact", () => {
  const data=W.preset(), b=readWave(data,3);
  const size = 4*Math.round(44100*240/data.bpm);
  assert.equal(b.length, 44 + size * 3);
  assert.equal(b.readUInt32LE(4), b.length - 8);
  assert.equal(b.subarray(8,16).toString(), "WAVEfmt ");
  assert.equal(b.readUInt16LE(20), 1);
  assert.equal(b.readUInt16LE(22), 2);
  assert.equal(b.readUInt32LE(24), 44100);
  assert.equal(b.readUInt32LE(28), 176400);
  assert.equal(b.readUInt16LE(34), 16);
  assert.equal(b.readUInt32LE(40), b.length-44);
  assert.deepEqual(b.subarray(44,44+size), b.subarray(44+size,44+size*2));
  assert.deepEqual(b.subarray(44,44+size), b.subarray(44+size*2));
  assert.deepEqual(readWave(data,3),b);
});

test("mute has precedence over solo; blank loops are digital silence", () => {
  const a = W.preset();
  a.tracks[4].solo = a.tracks[4].mute = true;
  assert.equal(W.events(a).length,0);
  assert.ok(readWave(a).subarray(44).every(x=>x===0));
  assert.ok(readWave(blank()).subarray(44).every(x=>x===0));
});

test("hard left routing and tail wrap are honored on the final step", () => {
  const p=blank();
  p.bpm=200; p.swing=75;
  p.tracks[0].steps[15]=3;
  p.tracks[0].pan=-100;
  const {left,right}=W.render(p);
  assert.ok(left.slice(0,1000).some(x=>Math.abs(x)>.05));
  assert.ok(right.every(x=>x===0));
});

test("dense input cannot clip, produce NaN, or mutate the engine cache", () => {
  const p=blank();
  p.tracks.forEach(t=>{ t.volume=100; t.pan=0; t.steps.fill(3); });
  p.bpm=200;
  const {left,right}=W.render(p);
  assert.deepEqual(left,right);
  assert.ok(left.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
  left.fill(NaN);
  assert.deepEqual(W.render(p).left,right);
});

// A separate decoder checks deltas, actual note positions and file length — not
// just the two chunk names. No parsing logic is shared with the MIDI encoder.
function decode(b) {
  assert.equal(b.readUInt32BE(4),6);
  assert.equal(b.readUInt16BE(8),0);
  assert.equal(b.readUInt16BE(10),1);
  assert.equal(b.readUInt16BE(12),480);
  assert.equal(b.readUInt32BE(18),b.length-22);
  let pos=22,time=0,tempo;
  const hits=[],sounding=new Set();
  function vlq() {
    let n=0;
    for(let i=0;i<4;i++) {
      const x=b.readUInt8(pos++);
      n=n*128+(x&127);
      if (!(x&128)) return n;
    }
    assert.fail("truncated variable-length value");
  }
  while (pos<b.length) {
    time+=vlq();
    const type=b.readUInt8(pos++);
    if (type===255) {
      const kind=b[pos++],len=vlq();
      if(kind===81) tempo=b.readUIntBE(pos,3);
      if(kind===47) {
        assert.equal(pos,b.length);
        assert.equal(sounding.size,0);
        return {tempo,hits,time};
      }
      pos+=len;
    } else {
      const key=b[pos++],vel=b[pos++];
      assert.ok(vel<128 && key<128);
      if (type===0x99) {
        assert.ok(!sounding.has(key) && vel>0);
        sounding.add(key);
        hits.push([time,key,vel]);
      } else {
        assert.equal(type,0x89);
        assert.ok(sounding.delete(key));
      }
    }
  }
  assert.fail("missing end of track");
}

test("MIDI swing, tempo, velocities and downbeat repeat on the grid", () => {
  const p=blank();
  p.bpm=125; p.swing=75;
  p.tracks[1].volume=100;
  p.tracks[1].steps[1]=p.tracks[1].steps[15]=3;
  const result=decode(Buffer.from(W.midi(p,2)));
  assert.deepEqual(result,{tempo:480000,time:3840,
    hits:[[180,38,127],[1860,38,127],[2100,38,127],[3780,38,127]]});
});

test("MIDI keeps exact duration for silence and 1,536 overlapping events", () => {
  const p=blank();
  assert.equal(decode(Buffer.from(W.midi(p,16))).time,30720);
  for(const t of p.tracks) t.steps.fill(1);
  const dense=decode(Buffer.from(W.midi(p,16)));
  assert.equal(dense.hits.length,1536);
  assert.equal(dense.time,30720);
});

test("seeded variations stay valid and never change the input", () => {
  const p=blank();
  const variations = new Set();
  for (let i=0; i<256; i++) {
    const v=W.variation(p, i*104729);
    assert.deepEqual(W.validate(v),v);
    assert.equal(v.tracks[1].steps[12],3);
    variations.add(JSON.stringify(v.tracks));
  }
  assert.ok(variations.size>200);
  assert.deepEqual(p,blank());
});
