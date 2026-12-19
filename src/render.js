#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const w = require("./rhythm");
const usage = "Usage: pulseweft <pattern.json> <new.wav|new.mid> [bars:1-16]";
function main(args) {
  if (args.length === 1 && ["-h", "--help"].includes(args[0])) {
    console.log(usage);
    return;
  }
  if (args.length < 2 || args.length > 3) throw new Error(usage);
  const [src, dst, count = "1"] = args;
  const ext = path.extname(dst).toLowerCase();
  if (![".wav", ".mid"].includes(ext) || !/^(?:[1-9]|1[0-6])$/.test(count)) throw new Error(usage);
  const stat = fs.statSync(src);
  if (!stat.isFile() || stat.size > 65536) throw new Error("Expected a project file, at most 64 KiB");
  const data = w.validate(JSON.parse(fs.readFileSync(src, "utf8").replace(/^\uFEFF/, "")));
  const bytes = (ext === ".wav" ? w.wav : w.midi)(data, Number(count));
  fs.writeFileSync(dst, bytes, {flag: "wx"});
  console.log(dst + " · " + bytes.length + " bytes · " + count + " bar(s) at " + data.bpm + " BPM");
}
try { main(process.argv.slice(2)); }
catch (error) { console.error("pulseweft: " + error.message); process.exitCode = 2; }
