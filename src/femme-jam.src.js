(async function femmeJam() {
  // wait for spicetify
  while (!window.Spicetify?.Player?.addEventListener || !Spicetify.CosmosAsync) {
    await new Promise((r) => setTimeout(r, 300));
  }
  const { Player } = Spicetify;

  // settings
  const load = (key, fallback) => Number(localStorage.getItem("femmejam:" + key)) || fallback;
  const save = (key, value) => localStorage.setItem("femmejam:" + key, value);

  const ANIMATIONS = {
    vibe: { label: "Femme Vibe", bpm: 116.5 },
    jam: { label: "Femme Jam", bpm: 113.2 },
    dance: { label: "Femme Lil Dance", bpm: 125 },
    custom: { label: "Eigenes Video", bpm: 116.5 },
  };
  const RANDOM_POOL = ["vibe", "jam", "dance"];
  const BASE_WIDTH = 478;

  let choice = localStorage.getItem("femmejam:choice") || "vibe";
  let lowBpm = load("lowBpm", 100);
  let highBpm = load("highBpm", 135);
  let current = "vibe";
  let randomPick = "vibe";
  let loopBpm = ANIMATIONS.vibe.bpm;
  const own = {};
  let size = load("size", 150);
  let songBpm = null;
  let beats = null;

  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("femmejam", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const store = (mode) => db.transaction("files", mode).objectStore("files");
  const readVideo = (key) => new Promise((resolve) => {
    const req = store("readonly").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(undefined);
  });

  const toBlob = (base64) =>
    new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: "video/webm" });
  const defaults = {
    vibe: toBlob("__VIBE__"),
    jam: toBlob("__JAM__"),
    dance: toBlob("__DANCE__"),
    idle: toBlob("__IDLE__"),
  };


  const makeVideo = () => {
    const v = document.createElement("video");
    Object.assign(v, { loop: true, muted: true, playsInline: true, preload: "auto" });
    v.style.cssText = "position:fixed;z-index:9999;cursor:grab;touch-action:none;user-select:none;visibility:hidden";
    return v;
  };
  const videos = Object.fromEntries(
    [...Object.keys(ANIMATIONS), "idle"].map((name) => [name, makeVideo()]));

  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;z-index:10001;display:none;width:260px;max-height:calc(100vh - 180px);overflow:auto;padding:12px;border-radius:8px;background:#222;color:#fff;font-size:13px";
  panel.innerHTML = `
    <label>Animation BPM <input type="number" min="20" max="300" step="0.1" data-id="loopBpm" style="width:70px"></label><br><br>
    <label>Size <input type="range" min="100" max="500" data-id="size"></label>
    <p data-id="info"></p>
    <details>
      <summary>Animation Settings</summary><br>
      <label>Bei Musik<br>
        <select data-id="choice">
          <option value="vibe">Femme Vibe</option>
          <option value="jam">Femme Jam</option>
          <option value="dance">Femme Dance</option>
          <option value="custom">Custom Video</option>
          <option value="auto">BPM dependant</option>
          <option value="random">Random selection</option>
        </select></label><br><br>
      <div data-id="limits">
        <label>Animation: Vibe below <input type="number" min="40" max="250" data-id="lowBpm" style="width:60px"> BPM</label><br>
        <label>Animation: Jam between </label><br>
        <label>Animation: Dance over <input type="number" min="40" max="250" data-id="highBpm" style="width:60px"> BPM</label><br>
      </div>
    </details>
    <details>
      <summary>Custom Video</summary><br>
      <label>Active<br><input type="file" accept="video/webm" data-id="custom"></label><br><br>
      <label>Idle<br><input type="file" accept="video/webm" data-id="idle"></label><br><br>
      <button data-id="reset">Reset</button>
    </details>`;
  const $ = (id) => panel.querySelector(`[data-id="${id}"]`);
  $("loopBpm").value = loopBpm;
  $("size").value = size;
  $("choice").value = choice;
  $("lowBpm").value = lowBpm;
  $("highBpm").value = highBpm;
  $("limits").style.display = choice === "auto" ? "block" : "none";
  document.body.append(...Object.values(videos), panel);

  // Positions
  // lift: adjust height of WebM
  const LAYOUTS = {
    normal: {
      scale: 1,
      spots: [
        { x: 0.1, bottom: "bar", lift: 3 },
        { x: 0.295, bottom: 0, lift: 8 },
        { x: 0.685, bottom: 0, lift: 8 },
        { x: "right", bottom: "bar", lift: 3 },
      ],
    },
    full: { scale: 1.35, spots: [{ x: 0.787, bottom: 0, lift: 7 }] }, // weitere Plätze hier ergänzen
  };
  let mode = "normal";
  let dragging = false;
  const chosen = { normal: load("spotNormal", 4) - 1, full: load("spotFull", 1) - 1 };

  const playbar = () => document.querySelector(".Root__now-playing-bar");

  // Vollbild = die Playleiste ist an drei Stellen von etwas anderem verdeckt
  function detectMode() {
    if (document.fullscreenElement) return "full";
    const bar = playbar();
    const box = bar?.getBoundingClientRect();
    if (!box?.height) return "normal";
    const ours = [...Object.values(videos), panel];
    const covered = [0.05, 0.5, 0.95].every((part) => {
      const top = document.elementsFromPoint(box.left + box.width * part, box.top + box.height / 2)
        .find((el) => !ours.some((o) => o.contains(el)));
      return top && !bar.contains(top);
    });
    return covered ? "full" : "normal";
  }

  // WebM size difference compensation
  const refWidth = () => size * LAYOUTS[mode].scale;
  const widthOf = (name) => {
    const v = videos[name];
    return own[name] || !v.videoWidth ? refWidth() : (refWidth() * v.videoWidth) / BASE_WIDTH;
  };

  function spotPosition(spot) {
    const half = refWidth() / 2;
    const center = spot.x === "right" ? innerWidth - half - 20 : innerWidth * spot.x;
    const base = spot.bottom === "bar" ? playbar()?.offsetHeight || 90 : spot.bottom;
    return { center: Math.max(half, Math.min(innerWidth - half, center)), bottom: base + (spot.lift || 0) };
  }

  function moveTo(center, bottom) {
    for (const [name, v] of Object.entries(videos)) {
      const w = widthOf(name);
      v.style.width = w + "px";
      v.style.left = center - w / 2 + "px";
      v.style.bottom = bottom + "px";
    }
  }
  function placePanel() {
    const spots = LAYOUTS[mode].spots;
    const currentIdx = chosen[mode] ?? 0;
    const currentSpot = spots[currentIdx] ?? spots[0];
    const currentPos = spotPosition(currentSpot);

    const otherSpots = spots.filter((_, i) => i !== currentIdx);

    const candidates = otherSpots.length ? otherSpots : [currentSpot];

    const nearest = [...candidates].sort((a, b) => {
      const pa = spotPosition(a);
      const pb = spotPosition(b);
      const da = Math.hypot(pa.center - currentPos.center, pa.bottom - currentPos.bottom);
      const db = Math.hypot(pb.center - currentPos.center, pb.bottom - currentPos.bottom);
      return da - db;
    })[0];

    const target = spotPosition(nearest);
    const panelWidth = panel.offsetWidth || 260;

    panel.style.left = Math.max(8, Math.min(innerWidth - panelWidth - 8, target.center - panelWidth / 2)) + "px";

    panel.style.bottom = target.bottom + "px";
  }

  function place() {
    if (dragging) return;
    const spots = LAYOUTS[mode].spots;
    const { center, bottom } = spotPosition(spots[chosen[mode]] ?? spots[0]);
    moveTo(center, bottom);
    placePanel();
  }

  function makeDraggable(v) {
    let start = null;
    v.draggable = false;
    v.onpointerdown = (e) => {
      if (e.button !== 0) return;
      const box = v.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, center: box.left + box.width / 2, bottom: innerHeight - box.bottom };
      v.setPointerCapture(e.pointerId);
    };
    v.onpointermove = (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 5) return; // kleines Wackeln zählt als Klick
      dragging = true;
      for (const el of Object.values(videos)) el.style.transition = "none";
      moveTo(start.center + dx, start.bottom - dy);
    };
    v.onpointerup = () => {
      if (!start) return;
      start = null;
      if (!dragging) return togglePanel();
      dragging = false;
      // Den Platz wählen, dessen Mitte der Figur am nächsten ist
      const box = v.getBoundingClientRect();
      const distance = (spot) => {
        const p = spotPosition(spot);
        return Math.hypot(p.center - (box.left + box.width / 2),
          p.bottom - (innerHeight - box.bottom));
      };
      const spots = LAYOUTS[mode].spots;
      chosen[mode] = spots.indexOf([...spots].sort((a, b) => distance(a) - distance(b))[0]);
      save(mode === "full" ? "spotFull" : "spotNormal", chosen[mode] + 1);
      for (const el of Object.values(videos)) el.style.transition = "left .2s, bottom .2s";
      place();
    };
    v.onpointercancel = () => { start = null; dragging = false; place(); };
    v.onloadedmetadata = place;
  }

  addEventListener("resize", place);
  setInterval(() => { mode = detectMode(); place(); }, 300);

  // BPM adjustment logic
  function fit(rate) {
    while (rate > 1.6) rate /= 2;
    while (rate < 0.7) rate *= 2;
    return rate;
  }

  function applyRate() {
    const rate = songBpm ? fit(songBpm / loopBpm) : 1;
    videos[current].defaultPlaybackRate = rate;
    videos[current].playbackRate = rate;
    place();
    $("info").textContent = `${ANIMATIONS[current].label} | ${songBpm ? songBpm.toFixed(1) + " BPM" : "unbekannt"} | speed: ${rate.toFixed(2)}x`;
  }

  async function fetchSong(uri) {
    try {
      const data = await Spicetify.getAudioData(uri);
      if (data?.track?.tempo) {
        const list = data.beats?.map((b) => b.start);
        return { tempo: data.track.tempo, beats: list?.length > 1 ? list : null };
      }
    } catch (e) { console.debug("[femme-jam] getAudioData", e); }
    try {
      const id = uri.split(":")[2];
      const data = await Spicetify.CosmosAsync.get(
        `https://spclient.wg.spotify.com/audio-attributes/v1/audio-features/${id}?format=json`);
      if (data?.tempo) return { tempo: data.tempo, beats: null };
    } catch (e) { console.debug("[femme-jam] audio-features", e); }
    return null;
  }

  // animation picker
  function wanted() {
    let name = choice;
    if (choice === "random") name = randomPick;
    if (choice === "auto") {
      if (!songBpm || songBpm < lowBpm) name = "vibe";
      else name = songBpm > highBpm ? "dance" : "jam";
    }
    return ANIMATIONS[name] && videos[name].src ? name : "vibe";
  }

  function choose() {
    current = wanted();
    loopBpm = load("loopBpm_" + current, ANIMATIONS[current].bpm);
    $("loopBpm").value = loopBpm;
    applyRate();
    syncPlayState();
  }

  async function onSongChange() {
    const uri = Player.data?.item?.uri;
    songBpm = null;
    beats = null;
    const others = RANDOM_POOL.filter((name) => name !== randomPick);
    randomPick = others[Math.floor(Math.random() * others.length)];
    applyRate();
    if (!uri?.startsWith("spotify:track:")) return choose();
    const song = await fetchSong(uri);
    if (uri !== Player.data?.item?.uri) return;
    songBpm = song?.tempo ?? null;
    beats = song?.beats ?? null;
    choose();
  }

  // beat sync
  function followBeat() {
    const v = videos[current];
    if (!beats || !Player.isPlaying() || !v.duration) return;
    const now = Player.getProgress() / 1000;

    let i = beats.length - 2;
    while (i > 0 && beats[i] > now) i--;
    const beatLength = beats[i + 1] - beats[i];
    if (now < beats[0] || now > beats[beats.length - 1] || !(beatLength > 0)) return;

    const nodLength = v.duration / Math.max(1, Math.round((v.duration * loopBpm) / 60));
    const raw = songBpm / loopBpm;
    const perBeat = fit(raw) / raw;

    const target = ((i + (now - beats[i]) / beatLength) * perBeat) % 1;
    const phase = (v.currentTime % nodLength) / nodLength;
    let error = target - phase;
    error -= Math.round(error);

    const correction = Math.max(-0.25, Math.min(0.25, error));
    v.playbackRate = ((nodLength * perBeat) / beatLength) * (1 + correction);
  }
  setInterval(followBeat, 100);

  function syncPlayState(playing = Player.isPlaying()) {
    const active = playing ? videos[current] : videos.idle;
    for (const v of Object.values(videos)) {
      v.style.visibility = v === active ? "visible" : "hidden";
      if (v !== active) v.pause();
    }
    active.play().catch(() => {});
  }

  function setVideo(name, blob) {
    const v = videos[name];
    if (v.src) URL.revokeObjectURL(v.src);
    own[name] = blob !== defaults[name];
    if (blob) v.src = URL.createObjectURL(blob);
    else v.removeAttribute("src");
  }

  const togglePanel = () => { panel.style.display = panel.style.display === "none" ? "block" : "none"; place(); };
  const setChoice = (value) => {
    choice = value;
    save("choice", value);
    $("choice").value = value;
    $("limits").style.display = value === "auto" ? "block" : "none";
    choose();
  };
  Object.values(videos).forEach(makeDraggable);
  for (const name of ["custom", "idle"]) {
    $(name).onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      store("readwrite").put(file, name);
      setVideo(name, file);
      if (name === "custom") setChoice("custom");
      else choose();
    };
  }
  $("choice").onchange = (e) => setChoice(e.target.value);
  $("lowBpm").onchange = (e) => { lowBpm = Number(e.target.value) || 100; save("lowBpm", lowBpm); choose(); };
  $("highBpm").onchange = (e) => { highBpm = Number(e.target.value) || 135; save("highBpm", highBpm); choose(); };
  $("reset").onclick = () => {
    store("readwrite").clear();
    $("custom").value = "";
    $("idle").value = "";
    setVideo("custom", undefined);
    setVideo("idle", defaults.idle);
    if (choice === "custom") setChoice("vibe");
    else choose();
  };
  $("loopBpm").onchange = (e) => { loopBpm = Number(e.target.value) || ANIMATIONS[current].bpm; save("loopBpm_" + current, loopBpm); applyRate(); };
  $("size").oninput = (e) => { size = Number(e.target.value); save("size", size); applyRate(); };
  Player.addEventListener("songchange", onSongChange);
  Player.addEventListener("onplaypause", () => setTimeout(syncPlayState, 50));

  for (const name of ["vibe", "jam", "dance"]) setVideo(name, defaults[name]);
  setVideo("custom", await readVideo("custom"));
  setVideo("idle", (await readVideo("idle")) || defaults.idle);
  choose();
  onSongChange();
})();