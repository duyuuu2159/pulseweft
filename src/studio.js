(() => {
  "use strict";
  const W = globalThis.Weft;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const colors = ["#ff795c", "#ffab58", "#f0d76c", "#65dfbf", "#75bbfb", "#bb9bf8"];
  const words = {
    en: {
      load: "Open", save: "Export", preset: "Pattern", vary: "Variation", clear: "Clear",
      play: "Play", stop: "Stop", tempo: "Tempo", swing: "Swing", voice: "Track",
      volume: "Volume", pan: "Pan", level: "Velocity", hint1: "Click to toggle.",
      hint2: "Shift-click or hold to change velocity.", download: "Export loop",
      filename: "Name", type: "Format", wav: "Stereo · 44.1 kHz", mid: "Drums · channel 10",
      json: "Editable project", bars: "Bars", help: "Studio controls",
      local: "Patterns stay in this browser when storage is available. Export JSON to keep a portable copy.",
      undo: "Undo", redo: "Redo", close: "Close", page: "Switch steps",
      mute: "Mute", solo: "Solo", edit: "Mix", step: "Step",
      saved: "Saved locally", unsaved: "Storage off · export JSON",
      audio: "Audio unavailable. Enable sound in this browser or export WAV.",
      invalid: "Import failed. Choose a valid Pulseweft JSON file (64 KiB max).",
      space: "Play / stop", arrow: "Navigate pads", strength: "Set velocity directly",
      levelNames: ["Off", "Soft", "Hit", "Accent"], voices: W.VOICES.map(v => v.name),
      title: "Rhythm studio", bar: "1 bar", sec: "s", center: "Center",
      empty: "Silent loop: check your pads, mutes and levels.", change: "Choose a pattern"
    },
    zh: {
      load: "打开", save: "导出", preset: "节奏型", vary: "变奏", clear: "清空",
      play: "播放", stop: "停止", tempo: "速度", swing: "摇摆", voice: "音轨",
      volume: "音量", pan: "声像", level: "力度", hint1: "点击切换鼓点。",
      hint2: "按住 Shift 点击，或长按格子调节力度。", download: "导出节奏",
      filename: "文件名", type: "格式", wav: "立体声 · 44.1 kHz", mid: "鼓组 · 通道 10",
      json: "可继续编辑的工程", bars: "小节数", help: "操作与快捷键",
      local: "浏览器允许时会自动保存在本机。请导出 JSON 作为可迁移的工程备份。",
      undo: "撤销", redo: "重做", close: "关闭", page: "切换前后八步",
      mute: "静音", solo: "独奏", edit: "混音", step: "步",
      saved: "已在本地保存", unsaved: "本地存储不可用，请导出 JSON",
      audio: "无法播放，请启用浏览器声音或导出 WAV。",
      invalid: "导入失败，请选择有效的 Pulseweft JSON 工程（不超过 64 KiB）。",
      space: "播放 / 停止", arrow: "移动鼓点焦点", strength: "直接设置力度",
      levelNames: ["关闭", "轻", "中", "重"], voices: ["底鼓", "军鼓", "拍手", "踩镲", "沙锤", "通鼓"],
      title: "节奏工作室", bar: "1 小节", sec: " 秒", center: "居中",
      empty: "当前节奏无声，请检查鼓点、静音与音量。", change: "选择节奏型"
    }
  };
  const read = key => { try { return localStorage.getItem("pulseweft." + key); } catch { return null; } };
  const write = (key, value) => {
    try { localStorage.setItem("pulseweft." + key, value); return true; }
    catch { return false; }
  };
  const linkedLocale = new URLSearchParams(location.search).get("lang")?.toLowerCase();
  const linkedLanguage = ["zh", "zh-cn", "zh-hans"].includes(linkedLocale) ? "zh"
    : linkedLocale === "en" ? "en" : null;
  const savedLanguage = read("lang");
  let lang = linkedLanguage ?? (["zh", "en"].includes(savedLanguage)
    ? savedLanguage : /^zh/i.test(navigator.language) ? "zh" : "en");
  const t = key => words[lang][key];
  let data = W.preset();
  try { data = W.validate(JSON.parse(read("project"))); } catch { /* first visit or invalid cache */ }
  let selected = 0, page = 0, focus = [0, 0], active = -1, pendingSlider = null;
  let audio = null, loop = null, pcm, generation = 0, updateId = 0, animation = 0;
  const past = [], future = [], rows = [], labels = [];
  const controls = ["bpm", "swing", "volume", "pan"];
  const compact = matchMedia("(max-width: 730px)");
  const button = (cls, str = "") => {
    const el = document.createElement("button");
    el.className = cls;
    el.type = "button";
    el.textContent = str;
    return el;
  };
  function alertUser(message = "") { $("#alert").textContent = message; }
  function label(el, title) { el.title = title; el.setAttribute("aria-label", title); }
  function switcher(el, value) { el.setAttribute("aria-pressed", String(value)); }

  // A loop is scheduled by the audio device, never by a UI timer. During an
  // edit crossfade the replacement at the same fractional position in the bar.
  function phase(time) {
    if (!loop) return 0;
    return ((time - loop.origin) / loop.duration % 1 + 1) % 1;
  }
  function fadeOut(at) {
    if (!loop) return;
    const { source, gain } = loop;
    const param = gain.gain;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at);
    else {
      param.cancelScheduledValues(at);
      param.setValueAtTime(param.value, at);
    }
    param.linearRampToValueAtTime(0, at + .012);
    source.stop(at + .013);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
  }
  function replaceAudio() {
    const buffer = audio.createBuffer(2, pcm.frames, pcm.rate);
    buffer.copyToChannel(pcm.left, 0);
    buffer.copyToChannel(pcm.right, 1);
    const source = audio.createBufferSource(), gain = audio.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(audio.destination);
    const at = audio.currentTime + .007;
    const offset = phase(at) * buffer.duration;
    const old = Boolean(loop);
    fadeOut(at);
    gain.gain.setValueAtTime(old ? 0 : .82, at);
    gain.gain.linearRampToValueAtTime(.82, at + .012);
    source.start(at, offset);
    loop = { source, gain, origin: at - offset, duration: buffer.duration };
  }
  function setPlayhead(n) {
    if (n === active) return;
    active = n;
    labels.forEach((el, j) => el.classList.toggle("now", j === n));
    for (const row of rows) row.pads.forEach((pad, j) => pad.classList.toggle("now", j === n));
    $("#count").textContent = n < 0 ? "1.01" : (1 + Math.floor(n / 4)) + "." + String(n % 4 + 1).padStart(2, "0");
    $("#page").classList.toggle("away", n >= 0 && Math.floor(n / 8) !== page);
  }
  function animate() {
    if (!loop) return;
    const fraction = phase(Math.max(audio.currentTime, loop.origin));
    let step = 0;
    while (step < 15 && W.ticks(step + 1, data.swing) <= fraction * 1920) step++;
    setPlayhead(step);
    $("#needle").style.left = (fraction * 100) + "%";
    animation = requestAnimationFrame(animate);
  }
  function transport() {
    switcher($("#start"), !!loop);
    $("#start use").setAttribute("href", loop ? "#stop" : "#play");
    $("#start span").textContent = t(loop ? "stop" : "play");
  }
  function stop() {
    generation++;
    if (loop) fadeOut(audio.currentTime);
    loop = null;
    cancelAnimationFrame(animation);
    setPlayhead(-1);
    $("#needle").style.left = "0";
    transport();
  }
  async function play() {
    if (loop) return stop();
    const id = ++generation;
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if (id !== generation) return;
      flushAudio();
      replaceAudio();
      transport();
      animate();
    } catch { stop(); alertUser(t("audio")); }
  }
  function wave() {
    const canvas = $("#wave"), ctx = canvas.getContext("2d");
    const {width, height} = canvas, center = height / 2;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#a7cfbd";
    for (let x = 0; x < width; x += 4) {
      const from = Math.floor(x * pcm.frames / width), to = Math.floor((x+4) * pcm.frames / width);
      let peak = 0;
      for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(pcm.left[i]), Math.abs(pcm.right[i]));
      const bar = Math.max(1, center * peak);
      ctx.fillRect(x, center - bar, 2.5, 2 * bar);
    }
  }
  function flushAudio() {
    cancelAnimationFrame(updateId);
    updateId = 0;
    pcm = W.render(data);
    wave();
    if (loop) replaceAudio();
    alertUser(W.events(data).length ? "" : t("empty"));
  }
  function scheduleAudio() {
    if (!updateId) updateId = requestAnimationFrame(flushAudio);
  }
  function save() {
    const stored = write("project", JSON.stringify(data));
    $("#saved").textContent = t(stored ? "saved" : "unsaved");
    $("#saved").classList.toggle("warning", !stored);
  }
  function remember(before) {
    if (JSON.stringify(data) === JSON.stringify(before)) return;
    past.push(before);
    if (past.length > 100) past.shift();
    future.length = 0;
    save();
  }
  function endSlider() {
    if (!pendingSlider) return;
    remember(pendingSlider);
    pendingSlider = null;
    render();
  }
  function edit(fn) {
    endSlider();
    const before = W.validate(data);
    fn();
    remember(before);
    render();
    scheduleAudio();
  }
  function moveHistory(source, dest) {
    endSlider();
    if (!source.length) return;
    dest.push(data);
    data = source.pop();
    save();
    render();
    scheduleAudio();
  }
  function select(i) {
    selected = i;
    render();
  }
  function hit(i, j, shift, level) {
    focus = [i, j];
    edit(() => {
      selected = i;
      const steps = data.tracks[i].steps;
      steps[j] = level ?? (shift ? steps[j] % 3 + 1 : steps[j] ? 0 : 2);
    });
  }
  function setPage(n) {
    page = n;
    if (compact.matches && Math.floor(focus[1] / 8) !== page) focus[1] = page*8 + focus[1] % 8;
    $("#grid").dataset.page = page;
    $("#page").textContent = page ? "9–16 ⇄" : "1–8 ⇄";
    $("#page").classList.toggle("away", active >= 0 && Math.floor(active / 8) !== page);
    render();
  }
  function padKey(e, i, j) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[0-3]$/.test(e.key)) {
      hit(i, j, false, Number(e.key));
      e.preventDefault();
      return;
    }
    const delta = { ArrowLeft: [0,-1], ArrowRight: [0,1], ArrowDown: [1,0], ArrowUp: [-1,0] }[e.key];
    if (!delta) return;
    e.preventDefault();
    focus = [(i + delta[0] + 6) % 6, (j + delta[1] + 16) % 16];
    setPage(Math.floor(focus[1] / 8));
    rows[focus[0]].pads[focus[1]].focus();
  }
  function makePad(i,j) {
    const pad = button("step");
    pad.dataset.half = Math.floor(j / 8);
    pad.dataset.step = j + 1;
    let hold = 0, held = false;
    const release = () => clearTimeout(hold);
    pad.onpointerdown = e => {
      if (e.button !== 0) return;
      held = false;
      hold = setTimeout(() => { held = true; hit(i,j,true); }, 450);
    };
    pad.onpointerleave = pad.onpointercancel = pad.onpointerup = release;
    pad.oncontextmenu = e => e.preventDefault();
    pad.onclick = e => {
      if (!held || e.detail === 0) hit(i,j,e.shiftKey);
      held = false;
    };
    pad.onkeydown = e => padKey(e, i, j);
    return pad;
  }
  function makeGrid() {
    for (let j = 0; j < 16; j++) {
      const tick = document.createElement("span");
      tick.className = "number";
      tick.dataset.half = Math.floor(j / 8);
      tick.textContent = String(j + 1).padStart(2, "0");
      labels.push(tick);
      $("#timeline").append(tick);
    }
    W.VOICES.forEach((v, i) => {
      const row = document.createElement("div");
      row.className = "row instrument";
      row.style.setProperty("--tone", colors[i]);
      const track = document.createElement("div");
      track.className = "track";
      const name = button("name"), mute = button("toggle mute", "M"), solo = button("toggle solo", "S");
      name.onclick = () => select(i);
      for (const [toggle, field] of [[mute,"mute"],[solo,"solo"]]) {
        toggle.onclick = () => edit(() => {
          selected = i;
          data.tracks[i][field] = !data.tracks[i][field];
        });
      }
      track.append(name, mute, solo);
      const pads = Array.from({length:16}, (_, j) => makePad(i,j));
      row.append(track, ...pads);
      $("#grid").append(row);
      rows.push({row, name, mute, solo, pads});
    });
  }
  function syncControls() {
    const track = data.tracks[selected];
    for (const id of controls) {
      const value = (id === "bpm" || id === "swing" ? data : track)[id];
      const el = $("#" + id);
      el.value = value;
      const display = id === "pan"
        ? value ? (value < 0 ? "L " : "R ") + Math.abs(value) : t("center")
        : value + (id === "volume" ? "%" : "");
      $("#" + id + "out").textContent = display;
      el.style.setProperty("--fill", (value - Number(el.min)) / (Number(el.max) - Number(el.min)) * 100 + "%");
      el.setAttribute("aria-label", t(id === "bpm" ? "tempo" : id));
      el.setAttribute("aria-valuetext", String(display));
    }
    $("#duration").textContent = t("bar") + "  /  " + (240 / data.bpm).toFixed(2) + t("sec");
  }
  function render() {
    $("#project").textContent = data.name;
    $("#project").title = data.name;
    $("#presets").value = "";
    $("#back").disabled = !past.length;
    $("#forward").disabled = !future.length;
    $("#current").textContent = t("voices")[selected];
    $(".mixer").style.setProperty("--tone", colors[selected]);
    rows.forEach(({row, name, mute, solo, pads}, i) => {
      const track = data.tracks[i], voice = t("voices")[i];
      row.classList.toggle("quiet", !W.enabled(data, track));
      name.textContent = voice;
      switcher(name, selected === i);
      label(name, t("edit") + " · " + voice);
      switcher(mute, track.mute);
      switcher(solo, track.solo);
      label(mute, t("mute") + " · " + voice);
      label(solo, t("solo") + " · " + voice);
      pads.forEach((pad, j) => {
        const level = track.steps[j];
        pad.dataset.level = level;
        pad.tabIndex = focus[0] === i && focus[1] === j ? 0 : -1;
        switcher(pad, level > 0);
        pad.setAttribute("aria-label", voice + " · " + t("step") + " " + (j + 1) + " · " + t("levelNames")[level]);
      });
    });
    syncControls();
    transport();
  }
  function localize() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = "Pulseweft — " + t("title");
    $("#lang").textContent = lang === "zh" ? "EN" : "中文";
    $$("[data-t]").forEach(el => el.textContent = t(el.dataset.t));
    $$("[data-label]").forEach(el => label(el, t(el.dataset.label)));
    $("#presets").options[0].textContent = t("change");
    $("#keys").replaceChildren();
    const items = [["Space", "space"], ["← ↑ ↓ →", "arrow"], ["0 – 3", "strength"],
      ["Ctrl / ⌘ Z", "undo"], ["Ctrl / ⌘ ⇧ Z", "redo"], ["R", "vary"], ["Ctrl / ⌘ S", "save"]];
    for (const [key, action] of items) {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = key;
      dd.textContent = t(action);
      $("#keys").append(dt,dd);
    }
    if ($("#saved").textContent) $("#saved").textContent = t($("#saved").classList.contains("warning") ? "unsaved" : "saved");
    if (!W.events(data).length) alertUser(t("empty"));
    render();
  }
  function exportProject(e) {
    e.preventDefault();
    const name = $("#filename").value.trim();
    if (!name) {
      $("#filename").focus();
      return;
    }
    const base = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\.+$/g, "").trim() || "pulseweft";
    const fmt = new FormData(e.target).get("format");
    const bars = Number($("#bars").value);
    const file = fmt === "json" ? JSON.stringify(W.validate({...data, name}), null, 2) + "\n"
      : fmt === "wav" ? W.wav(data, bars) : W.midi(data, bars);
    const type = {json:"application/json", wav:"audio/wav", mid:"audio/midi"}[fmt];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([file], {type}));
    a.download = base + "." + fmt;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    $("#download").close();
  }
  function initControls() {
    $("#presets").add(new Option("", "", true, true));
    $("#presets").options[0].disabled = true;
    W.presets.forEach((name,i) => $("#presets").add(new Option(name, String(i))));
    $("#presets").onchange = e => edit(() => { data = W.preset(Number(e.target.value)); });
    $("#page").onclick = () => setPage(1 - page);
    compact.addEventListener("change", () => setPage(Math.floor(focus[1]/8)));
    for (const id of controls) {
      const el = $("#" + id);
      el.oninput = () => {
        pendingSlider ??= W.validate(data);
        const target = id === "bpm" || id === "swing" ? data : data.tracks[selected];
        target[id] = Number(el.value);
        syncControls();
        scheduleAudio();
      };
      el.onchange = el.onblur = endSlider;
    }
    $("#start").onclick = play;
    $("#vary").onclick = () => edit(() => {
      data = W.variation(data, Math.floor(Math.random() * 4294967296));
    });
    $("#clear").onclick = () => edit(() => { for (const track of data.tracks) track.steps.fill(0); });
    $("#back").onclick = () => moveHistory(past, future);
    $("#forward").onclick = () => moveHistory(future, past);
    $("#lang").onclick = () => {
      lang = lang === "en" ? "zh" : "en";
      write("lang", lang);
      localize();
    };
    $("#help").onclick = () => $("#guide").showModal();
    $$("[data-close]").forEach(el => el.onclick = () => el.closest("dialog").close());
    $("#save").onclick = () => {
      $("#filename").value = data.name;
      $("#download").showModal();
      $("#filename").focus();
      $("#filename").select();
    };
    $("#load").onclick = () => $("#upload").click();
    $("#upload").onchange = async e => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error();
        const project = W.validate(JSON.parse((await file.text()).replace(/^\uFEFF/, "")));
        edit(() => { data = project; });
      } catch { alertUser(t("invalid")); }
    };
    $("#exporter").onchange = () => { $("#bars").disabled = $("#exporter").elements.format.value === "json"; };
    $("#exporter").onsubmit = exportProject;
    document.addEventListener("keydown", e => {
      if (e.defaultPrevented || $("dialog[open]") || e.target.matches("input, select, textarea, [contenteditable]")) return;
      const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (e.altKey || e.repeat) return;
      if (ctrl && key === "z") (e.shiftKey ? $("#forward") : $("#back")).click();
      else if (ctrl && key === "y") $("#forward").click();
      else if (ctrl && key === "s") $("#save").click();
      else if (!ctrl && key === "r") $("#vary").click();
      else if (!ctrl && key === " " && !e.target.closest("button:not(.step)")) play();
      else return;
      e.preventDefault();
    });
    window.addEventListener("pagehide", stop);
  }
  makeGrid();
  initControls();
  localize();
  setPage(0);
  flushAudio();
})();
