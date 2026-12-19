#!/usr/bin/env node
"use strict";
// Compile the source tree into a single portable HTML document. No dependencies.
const fs = require("node:fs"), path = require("node:path");
function read(file) { return fs.readFileSync(path.join(__dirname,"..",file),"utf8"); }
const inline = file => "<script>\n" + read(file).replace(/<\/script/gi,"<\\/script") + "\n</script>";
const icon="data:image/svg+xml;base64,"+Buffer.from(read("src/mark.svg")).toString("base64");
const html = read("index.html")
  .replaceAll("src/mark.svg", icon)
  .replace('<link rel="stylesheet" href="src/studio.css">', () => "<style>\n"+read("src/studio.css")+"</style>")
  .replace('<script defer src="src/rhythm.js"></script>', "")
  .replace('<script defer src="src/studio.js"></script>', "")
  .replace("</body>", () => inline("src/rhythm.js")+"\n"+inline("src/studio.js")+
    "\n<!--\n"+read("LICENSE").replaceAll("--","—")+"\n-->\n</body>");
if (html.includes('="src/')) throw Error("missing inline asset");
const dest=process.argv[2] || "pulseweft.html";
if (path.extname(dest).toLowerCase()!==".html") throw Error("Use an .html destination");
fs.writeFileSync(dest,html,{flag:"wx"});
console.log("Wrote "+dest+" ("+Buffer.byteLength(html)+" bytes)");
