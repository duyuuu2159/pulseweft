// Optional real-browser acceptance run. Use playwright-core + BROWSER_EXE.
"use strict";
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const W = require("../src/rhythm.js");

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "weft-browser-"));
  const errors = [], external = [];
  const browser = await chromium.launch({headless: true, executablePath: process.env.BROWSER_EXE});
  try {
    const page = await browser.newPage({acceptDownloads: true, locale:"en-US", viewport:{width:1366, height:875}});
    page.setDefaultTimeout(7000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (/^https?:/i.test(r.url())) external.push(r.url()); });
    // Tap the real Web Audio output. No fake AudioContext and no external audio.
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (node, ...rest) {
        if (node === this.context.destination && this instanceof GainNode) {
          const meter = this.context.createAnalyser();
          connect.call(this, meter);
          window.outputLevel = () => {
            const out = new Float32Array(meter.fftSize);
            meter.getFloatTimeDomainData(out);
            return out.some(x => Math.abs(x) > .00001);
          };
        }
        return connect.call(this, node, ...rest);
      };
    });
    const url = pathToFileURL(process.env.STUDIO_PATH || path.resolve(__dirname,"../index.html")).href;
    await page.goto(url);
    const click = s => page.locator(s).click();
    const value = s => page.locator(s).textContent();
    const level = s => page.locator(s).getAttribute("data-level");
    assert.equal(await value("#project"), "Night Train");
    assert.equal(await page.locator(".step:visible").count(), 96);
    assert.equal(await page.locator(".instrument").count(), 6);
    const shot = async file => {
      if (process.env.SCREENSHOTS)
        await page.screenshot({path:path.join(process.env.SCREENSHOTS, file), fullPage:true});
    };
    await shot("studio.png");
    await click("#start");
    await page.waitForFunction(() => window.outputLevel?.() === true);
    await page.waitForSelector(".step.now");
    await page.waitForFunction(() => document.querySelector("#count").textContent !== "1.01");
    const pad = ".instrument:nth-child(2) .step[data-step='2']";
    await click(pad);
    assert.equal(await level(pad), "2");
    await page.locator(pad).click({modifiers:["Shift"]});
    assert.equal(await level(pad), "3");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("1");
    assert.equal(await level(pad.replace("'2'","'3'")), "1");
    await click("#back");
    await click("#back");
    assert.equal(await level(pad), "2");
    await click("#forward");
    assert.equal(await level(pad), "3");
    await click("#start");
    assert.equal(await page.locator("#start").getAttribute("aria-pressed"), "false");
    await page.reload();
    assert.equal(await level(pad), "3");
    await click("#clear");
    assert.equal(await page.locator('.step[aria-pressed="true"]').count(), 0);
    await click("#back");
    await click("#vary");
    assert.match(await value("#project"), /^Variation /);
    await click(".instrument:nth-child(4) .solo");
    assert.equal(await page.locator(".quiet").count(),5);
    await page.locator("#volume").press("ArrowLeft");
    assert.equal(await value("#volumeout"), "63%");
    await click(".instrument:nth-child(4) .mute");
    assert.equal(await page.locator(".quiet").count(),6);
    await page.selectOption("#presets", "0");
    await page.setInputFiles("#upload", {name:"bad.json",mimeType:"application/json",buffer:Buffer.from("{}")});
    await page.waitForFunction(() => document.querySelector("#alert").textContent.includes("Import"));
    assert.equal(await value("#project"), "Night Train");
    const sample = W.preset(2);
    sample.name = "试音";
    await page.setInputFiles("#upload", {name:"ok.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(sample))});
    await page.waitForFunction(() => document.querySelector("#project").textContent === "试音");
    for (const fmt of ["wav","mid","json"]) {
      await click("#save");
      await click("input[value='" + fmt + "']");
      assert.equal(await page.isDisabled("#bars"), fmt === "json");
      if (fmt !== "json") await page.selectOption("#bars","2");
      const result = page.waitForEvent("download");
      await click("#exporter [type=submit]");
      const file = await result;
      assert.equal(file.suggestedFilename(), "试音." + fmt);
      const target = path.join(tmp, file.suggestedFilename());
      await file.saveAs(target);
      const bytes = fs.readFileSync(target);
      if (fmt === "json") assert.deepEqual(JSON.parse(bytes.toString()), sample);
      else if (fmt === "mid") assert.deepEqual(bytes, Buffer.from(W.midi(sample,2)));
      else {
        // Audio synthesis math may vary by a single LSB across JS engines.
        const expected = Buffer.from(W.wav(sample,2));
        assert.equal(bytes.length, expected.length);
        assert.deepEqual(bytes.subarray(0,44),expected.subarray(0,44));
        for (let j=44;j<bytes.length;j+=2)
          assert.ok(Math.abs(bytes.readInt16LE(j) - expected.readInt16LE(j)) <= 1);
      }
      console.log("download OK:",fmt,bytes.length);
    }
    await page.selectOption("#presets","0");
    await click("#lang");
    assert.equal(await value("#vary span"),"变奏");
    await click("#help");
    assert.equal(await page.locator("#keys dt").count(),7);
    await page.keyboard.press("Escape");
    for (const width of [320,360,390,540,620,730,731,768,940,1024,1440]) {
      await page.setViewportSize({width,height:844});
      const dimensions = await page.evaluate(() => {
        const rows = [...document.querySelectorAll(".instrument")];
        const visible = [...rows[0].querySelectorAll(".step")].filter(p => p.offsetWidth > 0);
        return {width:document.documentElement.scrollWidth, visible:visible.length,
          grid:document.querySelector("#grid").offsetHeight, min:Math.min(...visible.map(p=>p.offsetWidth))};
      });
      assert.ok(dimensions.width <= width && dimensions.grid < 500, JSON.stringify({width,dimensions}));
      assert.equal(dimensions.visible,width<=730?8:16);
      assert.ok(dimensions.min>=23);
      if (width===390) {
        await shot("mobile.png");
        await click("#page");
        assert.ok(await page.locator(".instrument:nth-child(2) .step[data-step='16']").isVisible());
        await click("#page");
      }
    }
    const blocked = await browser.newPage({locale:"en-US"});
    blocked.on("pageerror",e => errors.push(e.message));
    await blocked.addInitScript(() => Object.defineProperty(window,"localStorage",{get(){throw new Error("disabled");}}));
    await blocked.goto(url);
    await blocked.locator("#vary").click();
    assert.match(await blocked.locator("#saved").textContent(),/Storage off/);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    console.log("PASS: audible Web Audio signal, live edits, undo/redo, mixer, import/export, storage off, 11 viewports. No HTTP requests.");
  } finally {
    await browser.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(e => {console.error(e);process.exitCode=1;});
