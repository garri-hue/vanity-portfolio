// =====================================================
//  The game: asteroids, power-ups and a boss, in one 4-minute mission
//  It runs on a canvas, the same way the stars do: a loop that moves everything and draws it again.
// =====================================================
(function () {
  "use strict";

  const root = document.getElementById("game");
  if (!root) return;

  // =====================================================
  //  Settings: change numbers here to tune the game
  // =====================================================
  const CFG = {
    song: "audio/game_sound.mp3",            // the mission music
    fallbackSong: "audio/Forever_Still.mp3",  // used if the mission music file is missing
    sirenAt: 98.4,       // seconds into the mission: the boss warning siren starts (it lasts about 11.6 s)
    bossAt: 110,         // the boss flies in
    loopBackTo: 172,     // if the song ends while the boss is still alive, it jumps back to here
    powerUpAt: 56,       // the first star cluster appears
    lives: 3,
    rapidSeconds: 18,    // how long a star cluster gives you rapid fire
    bossHp: 440,
    musicVolume: 0.5,
    sfxVolume: 0.9
  };

  const $ = (id) => document.getElementById(id);
  const cv = $("gameCanvas");
  const g = cv.getContext("2d");
  const shipEl = $("playerShip");
  const el = {
    hud: $("gHud"), lives: $("gLives"), score: $("gScore"),
    bossBar: $("gBossBar"), bossFill: $("gBossFill"), bossName: $("gBossName"),
    skip: $("gSkip"), mute: $("gMute"),
    rapid: $("gRapid"), rapidFill: $("gRapidFill"), rapidLabel: $("gRapidLabel"),
    hints: $("gHints"), hintText: $("gHintText"),
    warning: $("gWarning"),
    gate: $("gGate"), launch: $("gLaunch"), gateSkip: $("gGateSkip"),
    end: $("gEnd"), endTitle: $("gEndTitle"), endText: $("gEndText"),
    enter: $("gEnter"), retry: $("gRetry"), endSkip: $("gEndSkip")
  };

  // small helpers
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeOut = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
  const siteMuted = () => !!(window.siteAudio && window.siteAudio.isMuted());

  // =====================================================
  //  Sound effects (the files in /audio, with built-in sounds as a backup)
  // =====================================================
  const SFX_FILES = {
    laser: "audio/laser.wav",
    explosion: "audio/explosion-small.mp3",
    hit: "audio/hit.mp3",
    bossHit: "audio/boss-hit.mp3",
    warning: "audio/boss-warning.mp3",
    bossDefeated: "audio/boss-defeated.mp3",
    win: "audio/win.wav",
    gameOver: "audio/game-over.wav"
  };
  // len = how many seconds to play (0 = all of it), vol = how loud. Some of your files are long or very loud.
  const SFX_SET = {
    laser:        { len: 0.28, vol: 1.9 },
    explosion:    { len: 1.1,  vol: 0.55 },
    hit:          { len: 0.5,  vol: 0.6 },
    bossHit:      { len: 0.9,  vol: 0.5 },
    warning:      { len: 0,    vol: 0.7 },
    bossDefeated: { len: 0,    vol: 0.8 },
    win:          { len: 1.6,  vol: 0.8 },
    gameOver:     { len: 1.3,  vol: 0.8 }
  };

  let actx = null, bus = null;
  const buffers = {};
  const lastPlayed = {};

  function newBus() {
    if (bus) { try { bus.disconnect(); } catch (e) {} }   // cutting the old bus silences anything still playing
    bus = actx.createGain();
    bus.gain.value = CFG.sfxVolume;
    bus.connect(actx.destination);
  }

  async function initAudio() {
    if (actx) {
      if (actx.state === "suspended") actx.resume();
      newBus();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
    newBus();
    await Promise.all(Object.keys(SFX_FILES).map(async (name) => {
      try {
        const res = await fetch(SFX_FILES[name]);
        if (!res.ok) throw new Error("missing");
        buffers[name] = await actx.decodeAudioData(await res.arrayBuffer());
      } catch (e) { /* a missing file is fine: a built-in sound is used instead */ }
    }));
  }

  // plays a sound; minGap stops the same sound from being triggered too often
  function sfx(name, opts) {
    if (!actx || siteMuted()) return;
    opts = opts || {};
    const now = performance.now() / 1000;
    if (opts.minGap && now - (lastPlayed[name] || 0) < opts.minGap) return;
    lastPlayed[name] = now;

    const buf = buffers[name];
    if (!buf) { synth(name); return; }
    const set = SFX_SET[name] || { len: 0, vol: 1 };
    const t = actx.currentTime;
    const dur = set.len || buf.duration;
    const vol = set.vol * (opts.vol || 1);
    const src = actx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate || 1;
    const gain = actx.createGain();
    gain.gain.setValueAtTime(vol, t);
    if (set.len) {                                   // fade the end so a trimmed sound doesn't click
      gain.gain.setValueAtTime(vol, t + Math.max(0, dur - 0.1));
      gain.gain.linearRampToValueAtTime(0, t + dur);
    }
    src.connect(gain);
    gain.connect(bus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // Built-in sounds, made from scratch by the browser. They are used when a file is missing,
  // and for the power-up pickup, which has no file.
  function synth(name) {
    const t = actx.currentTime;
    const tone = (type, f0, f1, dur, vol, delay) => {
      delay = delay || 0;
      const o = actx.createOscillator(), gn = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + delay + dur);
      gn.gain.setValueAtTime(0.0001, t + delay);
      gn.gain.exponentialRampToValueAtTime(vol, t + delay + 0.01);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      o.connect(gn); gn.connect(bus);
      o.start(t + delay); o.stop(t + delay + dur + 0.02);
    };
    const noise = (dur, vol) => {
      const len = Math.floor(actx.sampleRate * dur);
      const b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = actx.createBufferSource(), gn = actx.createGain();
      s.buffer = b; gn.gain.value = vol; s.connect(gn); gn.connect(bus); s.start(t);
    };
    switch (name) {
      case "powerup":                                  // a quick rising sparkle
        [0, 1, 2, 3, 4].forEach((i) => tone("triangle", 600 * Math.pow(1.26, i), 900 * Math.pow(1.26, i), 0.16, 0.22, i * 0.06));
        break;
      case "laser":        tone("square", 1400, 280, 0.12, 0.12); break;
      case "explosion":    noise(0.5, 0.5); break;
      case "hit":          noise(0.2, 0.5); tone("sawtooth", 200, 60, 0.2, 0.25); break;
      case "bossHit":      tone("square", 220, 90, 0.15, 0.2); break;
      case "warning":      [0, 1, 2, 3, 4, 5].forEach((i) => tone("sawtooth", 440, 880, 0.9, 0.18, i * 1.0)); break;
      case "bossDefeated": noise(1.4, 0.6); tone("sawtooth", 150, 30, 1.2, 0.3); break;
      case "win":          [0, 1, 2, 3].forEach((i) => tone("triangle", 440 * Math.pow(1.34, i), 440 * Math.pow(1.34, i), 0.3, 0.25, i * 0.18)); break;
      case "gameOver":     tone("sawtooth", 330, 70, 0.9, 0.25); break;
    }
  }

  // =====================================================
  //  The mission music
  // =====================================================
  const song = new Audio();
  song.preload = "none";                 // nothing is downloaded until the game opens
  let songSrc = CFG.song;
  let fadeId = 0;

  function fadeSong(target, ms, done) {
    const id = ++fadeId;
    const from = song.volume, t0 = performance.now();
    (function step(now) {
      if (id !== fadeId) return;
      const k = clamp((now - t0) / ms, 0, 1);
      song.volume = clamp(from + (target - from) * k, 0, 1);
      if (k < 1) requestAnimationFrame(step); else if (done) done();
    })(t0);
  }

  // the mission music file is missing (or not allowed): use another of your songs so the game is never silent
  song.addEventListener("error", () => {
    if (songSrc !== CFG.fallbackSong) {
      songSrc = CFG.fallbackSong;
      song.src = songSrc;
      if (mode === "playing" && !siteMuted()) startSong(0);
    }
  });

  // when the song ends while the game goes on, carry on from a lively part instead of going quiet
  song.addEventListener("ended", () => {
    if (mode !== "playing") return;
    song.currentTime = (songSrc === CFG.song && boss) ? CFG.loopBackTo : 0;
    song.volume = CFG.musicVolume;
    song.play().catch(() => {});
  });

  function startSong(from) {
    prepareAssets();
    if (siteMuted()) return;
    try { song.currentTime = from || 0; } catch (e) {}
    song.volume = 0;
    song.play().then(() => fadeSong(CFG.musicVolume, 1200)).catch(() => {});
  }

  function stopSong(ms) {
    fadeSong(0, ms || 600, () => song.pause());
  }

  // =====================================================
  //  Screen size and pictures
  // =====================================================
  let W = 0, H = 0, S = 1, DPR = 1;   // S shrinks or grows everything to fit the screen

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    S = clamp(Math.min(W / 1100, H / 700), 0.55, 1.25);
    if (W < 700) S = Math.max(S, 0.72);                            // phones: keep things big enough to see
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    // the ship picture: the visible ship is about 74 px wide, and the picture has empty space around it
    shipImgW = 180 * S;
    shipImgH = shipImgW * 591 / 900;
    shipEl.style.width = shipImgW + "px";
    shipEl.style.height = shipImgH + "px";
  }
  let shipImgW = 180, shipImgH = 118;
  // where the middle of the ship is inside its picture (measured from ship-anim.webp)
  const SHIP_CX = 0.5025, SHIP_CY = 0.4585, SHIP_NOSE = 0.142;
  shipEl.style.transformOrigin = (SHIP_CX * 100) + "% " + (SHIP_CY * 100) + "%";

  // the boss: cut the picture down to just the ship, so its size on screen is predictable
  const bossImg = new Image();
  let bossSprite = null, bossFlash = null;
  bossImg.onload = () => {
    let sx = 0, sy = 0, sw = bossImg.width, sh = bossImg.height;
    try {                                          // find the edges of the ship inside the picture
      const c = document.createElement("canvas");
      c.width = bossImg.width; c.height = bossImg.height;
      const x = c.getContext("2d");
      x.drawImage(bossImg, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) {
        if (d[(y * c.width + xx) * 4 + 3] > 40) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 > x0 && y1 > y0) { sx = x0; sy = y0; sw = x1 - x0 + 2; sh = y1 - y0 + 2; }
    } catch (e) { /* if the browser won't let us read the picture, we just use all of it */ }
    bossSprite = document.createElement("canvas");
    bossSprite.width = sw; bossSprite.height = sh;
    bossSprite.getContext("2d").drawImage(bossImg, sx, sy, sw, sh, 0, 0, sw, sh);
    bossFlash = document.createElement("canvas");   // a white copy, shown for a moment when the boss is hit
    bossFlash.width = sw; bossFlash.height = sh;
    const f = bossFlash.getContext("2d");
    f.drawImage(bossSprite, 0, 0);
    f.globalCompositeOperation = "source-atop";
    f.fillStyle = "rgba(255,255,255,0.85)";
    f.fillRect(0, 0, sw, sh);
  };

  // the big files (the boss picture and the song) are only downloaded when the game opens
  function prepareAssets() {
    if (!bossImg.getAttribute("src")) bossImg.src = "images/boss_ship.png";
    if (!song.getAttribute("src")) { song.preload = "auto"; song.src = songSrc; }
  }

  // asteroids are drawn from scratch (no picture files): rough rock shapes, shaded, with craters
  const ROCK_KINDS = {
    small:  { r: 17, hp: 1, score: 10 },
    medium: { r: 28, hp: 2, score: 25 },
    large:  { r: 44, hp: 4, score: 60 }
  };
  const rockSprites = { small: [], medium: [], large: [] };

  function makeRockSprite(r) {
    const scale = 2;                                // drawn at 2x so it stays sharp
    const size = Math.ceil((r * 2 + 8) * scale);
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d");
    x.translate(size / 2, size / 2);
    x.scale(scale, scale);
    const n = 12, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, rad = r * rand(0.76, 1);
      pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.closePath();
    const grad = x.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
    grad.addColorStop(0, "#9a9086");
    grad.addColorStop(0.5, "#5d5652");
    grad.addColorStop(1, "#262224");
    x.fillStyle = grad;
    x.fill();
    x.save();
    x.clip();
    for (let i = 0; i < 4; i++) {                   // craters
      const cx = rand(-r * 0.55, r * 0.55), cy = rand(-r * 0.55, r * 0.55), cr = rand(r * 0.12, r * 0.28);
      x.beginPath(); x.arc(cx, cy, cr, 0, Math.PI * 2);
      x.fillStyle = "rgba(20,16,16,0.45)"; x.fill();
      x.beginPath(); x.arc(cx - cr * 0.15, cy - cr * 0.15, cr, Math.PI * 0.9, Math.PI * 1.7);
      x.strokeStyle = "rgba(190,180,170,0.35)"; x.lineWidth = 1; x.stroke();
    }
    for (let i = 0; i < 26; i++) {                  // specks
      x.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.2)";
      x.fillRect(rand(-r, r), rand(-r, r), 1.2, 1.2);
    }
    x.restore();
    x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
    x.closePath();
    x.strokeStyle = "rgba(10,8,8,0.8)"; x.lineWidth = 1.5; x.stroke();
    return c;
  }
  Object.keys(ROCK_KINDS).forEach((k) => {
    for (let i = 0; i < 5; i++) rockSprites[k].push(makeRockSprite(ROCK_KINDS[k].r));
  });

  // =====================================================
  //  Game state
  // =====================================================
  let mode = "gate";            // "gate" (start screen) | "playing" | "ended"
  let paused = false;
  let clock = 0;                // seconds into the mission
  let score = 0;
  let lives = CFG.lives;
  let invuln = 0;
  let rapidTimer = 0;
  let nextRock = 1.2;
  let bossReached = false;      // after reaching the boss, a retry restarts the boss fight, not the whole mission
  let shake = 0;
  let leftDown = false, rightDown = false, touchMode = false;
  let flags = {};               // things that happen once per mission
  let boss = null;
  let lasers = [], rocks = [], shots = [], parts = [], pickups = [];
  const player = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, fireCd: 0 };
  const debug = { timeScale: 1, invincible: false };

  // the background stars scroll slowly past
  const bgStars = [];
  for (let i = 0; i < 120; i++) bgStars.push({ x: Math.random(), y: Math.random(), z: rand(0.3, 1) });

  // ---------- hints in the corner ----------
  // On a phone or tablet there is no mouse, so the hints talk about fingers instead
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const say = (mouseText, touchText) => (coarse ? touchText : mouseText);
  let hintTimer = null, hintShown = "";
  function hint(text) {
    if (text === hintShown) return;
    hintShown = text;
    clearInterval(hintTimer);
    let n = 0;
    el.hintText.textContent = "";
    hintTimer = setInterval(() => {
      n++;
      el.hintText.textContent = text.slice(0, n);
      if (n >= text.length) clearInterval(hintTimer);
    }, 24);
  }

  // ---------- effects ----------
  function addPart(p) { if (parts.length < 500) parts.push(p); }

  function explode(x, y, size, hot) {
    const n = Math.round(8 + size * 0.5);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, 220) * S * (0.5 + size / 60);
      addPart({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.35, 0.9), max: 0.9,
                size: rand(1.5, 3.5) * S, color: hot ? (Math.random() < 0.5 ? "255,190,90" : "255,110,50") : (Math.random() < 0.5 ? "255,220,160" : "180,170,160") });
    }
    addPart({ type: "ring", x: x, y: y, life: 0.45, max: 0.45, size: size * S * 1.6 });
    addPart({ type: "flash", x: x, y: y, life: 0.12, max: 0.12, size: size * S * 1.4 });
  }

  // =====================================================
  //  Spawning things
  // =====================================================
  function spawnRock(kind, x, y, vx, vy) {
    const k = ROCK_KINDS[kind];
    rocks.push({
      kind: kind, r: k.r * S, hp: k.hp, score: k.score,
      x: x, y: y, vx: vx, vy: vy,
      rot: rand(0, 6.28), vr: rand(-1.2, 1.2),
      sprite: rockSprites[kind][Math.floor(Math.random() * 5)],
      flash: 0, ember: 0
    });
  }

  function pickKind(t) {
    const r = Math.random();
    const big = t < 20 ? 0 : lerp(0.1, 0.3, clamp((t - 20) / 70, 0, 1));
    const mid = t < 8 ? 0.15 : 0.4;
    if (r < big) return "large";
    if (r < big + mid) return "medium";
    return "small";
  }

  function rockInterval(t) {
    if (t < 10) return 2.4;
    if (t < 40) return lerp(1.8, 1.2, (t - 10) / 30);
    if (t < 75) return lerp(1.2, 0.8, (t - 40) / 35);
    return lerp(0.8, 0.5, clamp((t - 75) / 23, 0, 1));
  }

  function spawnRandomRock() {
    const kind = pickKind(clock);
    const speedUp = 1 + clamp(clock / 100, 0, 1) * 0.6;
    const x = rand(0.06, 0.94) * W;
    spawnRock(kind, x, -50 * S, rand(-60, 60) * S, rand(120, 190) * S * speedUp);
  }

  // a few set pieces: a row of small rocks, and a V of rocks
  function formation(type) {
    const v = 150 * S;
    if (type === "row") {
      for (let i = 0; i < 6; i++) spawnRock("small", ((i + 0.5) / 6) * W, -40 * S, 0, v);
    } else {
      for (let i = -3; i <= 3; i++) spawnRock("small", W / 2 + i * 70 * S, -40 * S - Math.abs(i) * 55 * S, 0, v);
    }
  }

  function spawnPowerUp() {
    pickups.push({ x: rand(0.25, 0.75) * W, y: -40 * S, vy: 62 * S, t: 0 });
    hint("A star cluster is drifting in. Fly into it to unlock RAPID FIRE.");
  }

  function spawnBoss() {
    const bw = clamp(W * 0.3, 230 * S, 420 * S);
    const ratio = bossSprite ? bossSprite.height / bossSprite.width : 0.75;
    boss = {
      w: bw, h: bw * ratio, x: W / 2, y: -bw * ratio,
      hp: CFG.bossHp, max: CFG.bossHp, state: "entering", t: 0, phase: 1, fireT: 2, count: 0, flash: 0, hitSfx: 0
    };
    bossReached = true;
    el.bossBar.hidden = false;
    el.bossFill.style.width = "100%";
    hint("Hit the boss to drain its hull. Dodge the orange shots!");
  }

  // =====================================================
  //  Shooting
  // =====================================================
  function nose() { return player.y - (player.fireOffset || 36 * S); }

  function fireLaser(offsetX, spread) {
    lasers.push({ x: player.x + offsetX * S, y: nose(), vx: (spread || 0) * S, vy: -1000 * S, dmg: 1 });
  }

  function fireSingle() {
    fireLaser(0, 0);
    sfx("laser", { minGap: 0.05 });
    player.fireCd = 0.26;
    flags.fired = true;
  }

  function fireRapid() {
    fireLaser(-11, -14);
    fireLaser(11, 14);
    sfx("laser", { vol: 0.8, rate: rand(0.95, 1.1), minGap: 0.09 });
    player.fireCd = 0.075;
  }

  function bossShoot(x, y, angle, speed) {
    shots.push({ x: x, y: y, vx: Math.sin(angle) * speed * S, vy: Math.cos(angle) * speed * S, r: 8 * S });
  }

  // =====================================================
  //  Things that happen to the player and the rocks
  // =====================================================
  let travel = 0;               // how far the pointer has moved (to know when the player has tried moving)
  let checkpointScore = 0;
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

  function updateLives() {
    let html = "";
    for (let i = 0; i < CFG.lives; i++) html += '<i class="g-life' + (i >= lives ? " is-lost" : "") + '"></i>';
    el.lives.innerHTML = html;
  }
  function updateScore() { el.score.textContent = "SCORE " + String(Math.round(score)).padStart(6, "0"); }

  function hurt() {
    if (invuln > 0 || debug.invincible || mode !== "playing") return;
    lives--;
    invuln = 2.2;
    shake = 0.45;
    sfx("hit");
    explode(player.x, player.y, 22, true);
    updateLives();
    if (lives <= 0) lose();
  }

  function destroyRock(r, byPlayer) {
    r.hp = 0;
    explode(r.x, r.y, r.r / S, true);
    sfx("explosion", { minGap: 0.07, vol: r.kind === "large" ? 1 : 0.7 });
    if (byPlayer) {
      score += r.score;
      updateScore();
      if (!flags.firstKill) { flags.firstKill = true; hint(say("Nice shot! Hold the button to keep firing, and stay clear of the rocks.", "Nice shot! Stay clear of the rocks.")); }
    }
    if (r.kind === "large") {
      spawnRock("small", r.x - 14 * S, r.y, r.vx - 60 * S, r.vy * 0.9);
      spawnRock("small", r.x + 14 * S, r.y, r.vx + 60 * S, r.vy * 0.9);
    }
  }

  function hitBoss(x, y, dmg) {
    const b = boss;
    if (!b || b.state !== "fighting") {
      addPart({ type: "spark", x: x, y: y, vx: rand(-60, 60), vy: rand(20, 80), life: 0.25, max: 0.25, size: 2 * S, color: "160,200,255" });
      return;
    }
    b.hp -= dmg;
    b.flash = 0.06;
    score += 2;
    updateScore();
    sfx("bossHit", { minGap: 0.22 });
    for (let i = 0; i < 2; i++) addPart({ type: "spark", x: x, y: y, vx: rand(-120, 120) * S, vy: rand(0, 140) * S, life: 0.35, max: 0.35, size: 2.2 * S, color: "255,200,120" });
    if (b.hp <= 0) bossDies();
  }

  function bossDies() {
    const b = boss;
    b.state = "dying";
    b.dyingT = 0;
    b.nextBoom = 0;
    shots = [];
    rocks.forEach((r) => { if (r.hp > 0) destroyRock(r, false); });
    el.bossFill.style.width = "0%";
    sfx("bossDefeated");
    hint("Target destroyed. Outstanding flying, pilot.");
    fadeSong(0.18, 1500);
  }

  // =====================================================
  //  The boss's attacks
  // =====================================================
  function bossAttack(b) {
    const gunY = b.y + b.h * 0.28;
    const aim = Math.atan2(player.x - b.x, player.y - gunY);     // the angle that points at the player (0 = straight down)
    b.count++;
    if (b.phase === 1) {
      b.fireT = 1.5;
      for (let i = -1; i <= 1; i++) bossShoot(b.x + i * b.w * 0.26, gunY, i * 0.12, 240);
    } else if (b.phase === 2) {
      b.fireT = 1.1;
      bossShoot(b.x, gunY, aim, 300);
      if (b.count % 3 === 0) for (let i = -2; i <= 2; i++) bossShoot(b.x, gunY, i * 0.2, 230);
    } else {
      b.fireT = 0.8;
      bossShoot(b.x - b.w * 0.2, gunY, aim - 0.08, 330);
      bossShoot(b.x + b.w * 0.2, gunY, aim + 0.08, 330);
      if (b.count % 3 === 0) {
        const off = Math.random() * 6.28;
        for (let i = 0; i < 16; i++) bossShoot(b.x, gunY, off + (i / 16) * 6.28, 190);
      }
    }
  }

  function updateBoss(dt) {
    const b = boss;
    b.t += dt;
    b.flash = Math.max(0, b.flash - dt);
    const restY = b.h * 0.5 + H * 0.04 + 10;                       // where it hovers

    if (b.state === "entering") {
      b.y = lerp(-b.h, restY, easeOut(b.t / 3.2));
      if (b.t >= 3.2) { b.state = "fighting"; b.t = 0; }
    } else if (b.state === "fighting") {
      const speed = b.phase === 1 ? 0.4 : b.phase === 2 ? 0.6 : 0.85;
      b.sway = (b.sway || 0) + dt * speed;
      b.x = W / 2 + Math.sin(b.sway) * (W / 2 - b.w / 2 - 24 * S) * 0.9;
      b.y = restY + Math.sin(b.sway * 1.7) * 14 * S;
      b.fireT -= dt;
      if (b.fireT <= 0) bossAttack(b);

      const frac = b.hp / b.max;
      if (b.phase === 1 && frac <= 0.66) { b.phase = 2; sfx("bossHit", { vol: 1.6 }); hint("It's getting angry. Keep moving!"); }
      if (b.phase === 2 && frac <= 0.33) { b.phase = 3; sfx("bossHit", { vol: 1.6 }); hint("Final phase! Shoot it down!"); }
      if (frac <= 0.55 && !flags.pu2) { flags.pu2 = true; spawnPowerUp(); }
      if (frac < 0.5 && Math.random() < dt * 8) {                   // smoke from the damaged hull
        addPart({ type: "smoke", x: b.x + rand(-b.w * 0.3, b.w * 0.3), y: b.y + rand(-b.h * 0.2, b.h * 0.3), vx: rand(-20, 20), vy: rand(10, 50), life: 0.9, max: 0.9, size: rand(5, 10) * S });
      }
    } else if (b.state === "dying") {
      b.dyingT += dt;
      b.nextBoom -= dt;
      if (b.nextBoom <= 0) {
        b.nextBoom = 0.11;
        explode(b.x + rand(-b.w * 0.4, b.w * 0.4), b.y + rand(-b.h * 0.35, b.h * 0.35), rand(20, 48), true);
        shake = 0.5;
      }
      if (b.dyingT >= 3.2) { boss = null; win(); }
    }
  }

  // =====================================================
  //  One step of the game
  // =====================================================
  function update(dt) {
    clock += dt;

    // the ship glides after the pointer
    const k = 1 - Math.exp(-16 * dt);
    const oldX = player.x;
    player.tx = clamp(player.tx, 20 * S, W - 20 * S);
    player.ty = clamp(player.ty, H * 0.12, H - 30 * S);
    player.x += (player.tx - player.x) * k;
    player.y += (player.ty - player.y) * k;
    player.vx = (player.x - oldX) / Math.max(dt, 0.001);
    invuln = Math.max(0, invuln - dt);
    shake = Math.max(0, shake - dt * 1.6);

    // firing: left click = laser, right button held = rapid fire (once a star cluster has been collected)
    player.fireCd -= dt;
    const wantRapid = rapidTimer > 0 && (rightDown || (touchMode && leftDown));
    if (wantRapid) { if (player.fireCd <= 0) fireRapid(); }
    else if (leftDown && player.fireCd <= 0) fireSingle();
    rapidTimer = Math.max(0, rapidTimer - dt);

    // ---- the story of the mission, minute by minute
    if (!boss && clock < CFG.sirenAt) {
      nextRock -= dt;
      if (nextRock <= 0) { nextRock = rockInterval(clock); spawnRandomRock(); }
      if (clock > 62 && !flags.row) { flags.row = true; formation("row"); }
      if (clock > 82 && !flags.vee) { flags.vee = true; formation("vee"); }
    }
    if (clock >= CFG.powerUpAt && !flags.pu1) { flags.pu1 = true; spawnPowerUp(); }
    if (clock >= CFG.sirenAt && !flags.siren) {
      flags.siren = true;
      flags.sirenEnd = clock + 11;
      el.warning.hidden = false;
      sfx("warning");
      fadeSong(CFG.musicVolume * 0.55, 800);
      hint("WARNING: a huge hostile vessel is closing in. Get ready.");
    }
    if (flags.sirenEnd && clock >= flags.sirenEnd) {
      flags.sirenEnd = 0;
      el.warning.hidden = true;
      fadeSong(CFG.musicVolume, 1500);
    }
    if (clock >= CFG.bossAt && !flags.bossSpawned) { flags.bossSpawned = true; spawnBoss(); }

    // ---- hints for new players
    if (clock > 0.4 && !flags.h1) { flags.h1 = true; hint(say("Point with your mouse and your ship follows.", "Drag your finger to fly. Your ship follows above it.")); }
    if (flags.h1 && !flags.moved && travel > 350) { flags.moved = true; hint(say("LEFT CLICK to fire your laser. Shoot the asteroids!", "Keep a finger on the screen: your ship fires by itself. Shoot the asteroids!")); }
    if (clock > 12 && !flags.moved && !flags.nudge) { flags.nudge = true; hint(say("Move your mouse to fly. Click to fire.", "Drag a finger to fly. Touching the screen fires.")); }
    if (clock > 30 && flags.firstKill && !flags.h4) { flags.h4 = true; hint("Each asteroid that hits you costs one of your three lives."); }

    // ---- rocks
    rocks.forEach((r) => {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.rot += r.vr * dt;
      r.flash = Math.max(0, r.flash - dt);
      r.ember -= dt;
      if (r.ember <= 0) {                                         // sparks fall off the back of the burning rock
        r.ember = 0.04;
        const sp = Math.hypot(r.vx, r.vy) || 1, bx = -r.vx / sp, by = -r.vy / sp;
        addPart({ type: "ember", x: r.x + bx * r.r * rand(0.9, 1.6) + rand(-r.r * 0.4, r.r * 0.4), y: r.y + by * r.r * rand(0.9, 1.6) + rand(-r.r * 0.4, r.r * 0.4),
                  vx: bx * rand(20, 90) + rand(-25, 25), vy: by * rand(20, 90) + rand(-25, 25), life: 0.5, max: 0.5, size: rand(1.4, 3) * S });
      }
    });

    // ---- lasers hitting things
    lasers.forEach((l) => {
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      if (l.dead) return;
      for (let i = 0; i < rocks.length; i++) {
        const r = rocks[i];
        if (r.hp > 0 && dist2(l.x, l.y, r.x, r.y) < (r.r + 4 * S) * (r.r + 4 * S)) {
          l.dead = true;
          r.hp -= l.dmg;
          r.flash = 0.08;
          if (r.hp <= 0) destroyRock(r, true);
          return;
        }
      }
      if (boss && boss.state !== "dying") {
        const cx = boss.x, cy = boss.y + boss.h * 0.05, rx = boss.w * 0.42, ry = boss.h * 0.42;
        const nx = (l.x - cx) / rx, ny = (l.y - cy) / ry;
        if (nx * nx + ny * ny < 1) { l.dead = true; hitBoss(l.x, l.y, l.dmg); }
      }
    });
    lasers = lasers.filter((l) => !l.dead && l.y > -40 && l.x > -40 && l.x < W + 40);

    // ---- rocks hitting the ship
    rocks.forEach((r) => {
      if (r.hp > 0 && invuln <= 0 && dist2(r.x, r.y, player.x, player.y) < (r.r + 13 * S) * (r.r + 13 * S)) {
        destroyRock(r, false);
        hurt();
      }
    });
    rocks = rocks.filter((r) => r.hp > 0 && r.y < H + 120 && r.x > -140 && r.x < W + 140);

    // ---- the boss and its shots
    if (boss) updateBoss(dt);
    shots.forEach((s) => {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (invuln <= 0 && dist2(s.x, s.y, player.x, player.y) < (s.r + 11 * S) * (s.r + 11 * S)) { s.dead = true; hurt(); }
    });
    shots = shots.filter((s) => !s.dead && s.y < H + 40 && s.y > -60 && s.x > -60 && s.x < W + 60);

    // ---- star clusters (power-ups)
    pickups.forEach((p) => {
      p.y += p.vy * dt;
      p.t += dt;
      if (dist2(p.x, p.y, player.x, player.y) < (30 * S) * (30 * S)) {
        p.dead = true;
        rapidTimer = CFG.rapidSeconds;
        sfx("powerup");
        explode(p.x, p.y, 18, false);
        hint(say("RAPID FIRE online! Hold RIGHT CLICK to unleash it.", "RAPID FIRE online! Keep your finger down to unleash it."));
      }
    });
    pickups = pickups.filter((p) => !p.dead && p.y < H + 60);

    // ---- particles
    parts.forEach((p) => {
      p.life -= dt;
      if (p.vx !== undefined) { p.x += p.vx * dt; p.y += p.vy * dt; }
    });
    parts = parts.filter((p) => p.life > 0);

    // the music follows the sound button
    const m = siteMuted();
    if (m !== lastMuted) {
      lastMuted = m;
      if (m) stopSong(300);
      else startSong(songSrc === CFG.song ? clamp(clock, 0, (song.duration || 9999) - 2) : (song.currentTime || 0));
      updateMuteButton();
    }
  }
  let lastMuted = false;

  function updateMuteButton() { el.mute.textContent = siteMuted() ? "Sound off" : "Sound on"; }

  // =====================================================
  //  Drawing
  // =====================================================
  let bgT = 0;

  function sparkleShape(x, y, r, alpha) {                 // a little 4-pointed star, like the ones on the site
    const c = r * 0.18;
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x + c, y - c, x + r, y);
    g.quadraticCurveTo(x + c, y + c, x, y + r);
    g.quadraticCurveTo(x - c, y + c, x - r, y);
    g.quadraticCurveTo(x - c, y - c, x, y - r);
    g.fill();
  }

  function draw() {
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#04050c";
    g.fillRect(0, 0, W, H);

    // the shaking screen when something big happens
    if (shake > 0) g.translate(rand(-1, 1) * shake * 14 * S, rand(-1, 1) * shake * 14 * S);

    // background stars scrolling past
    g.fillStyle = "#fff";
    bgStars.forEach((s) => {
      const y = ((s.y + bgT * 0.035 * s.z) % 1) * H;
      g.globalAlpha = 0.25 + s.z * 0.6;
      g.beginPath();
      g.arc(s.x * W, y, s.z * 1.5 * S, 0, 6.283);
      g.fill();
    });
    g.globalAlpha = 1;

    // rocks, each with a fiery tail
    rocks.forEach((r) => {
      g.save();
      g.translate(r.x, r.y);
      g.rotate(Math.atan2(r.vy, r.vx) + Math.PI);
      const len = r.r * 3.6, grad = g.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, "rgba(255,150,60,0.55)");
      grad.addColorStop(0.4, "rgba(255,90,30,0.3)");
      grad.addColorStop(1, "rgba(255,50,20,0)");
      g.fillStyle = grad;                                         // the wide, soft part of the flame
      g.beginPath();
      g.moveTo(0, -r.r * 0.95);
      g.quadraticCurveTo(len * 0.5, -r.r * 0.55, len, 0);
      g.quadraticCurveTo(len * 0.5, r.r * 0.55, 0, r.r * 0.95);
      g.closePath();
      g.fill();
      const len2 = len * 0.6, grad2 = g.createLinearGradient(0, 0, len2, 0);
      grad2.addColorStop(0, "rgba(255,240,190,0.85)");
      grad2.addColorStop(1, "rgba(255,170,60,0)");
      g.fillStyle = grad2;                                        // the narrow, bright core
      g.beginPath();
      g.moveTo(0, -r.r * 0.5);
      g.quadraticCurveTo(len2 * 0.5, -r.r * 0.25, len2, 0);
      g.quadraticCurveTo(len2 * 0.5, r.r * 0.25, 0, r.r * 0.5);
      g.closePath();
      g.fill();
      g.restore();

      const size = (ROCK_KINDS[r.kind].r * 2 + 8) * S;
      g.save();
      g.translate(r.x, r.y);
      g.rotate(r.rot);
      g.drawImage(r.sprite, -size / 2, -size / 2, size, size);
      if (r.flash > 0) {
        g.globalAlpha = (r.flash / 0.08) * 0.55;
        g.fillStyle = "#fff";
        g.beginPath();
        g.arc(0, 0, r.r * 0.9, 0, 6.283);
        g.fill();
      }
      g.restore();
    });

    // star clusters
    pickups.forEach((p) => {
      g.save();
      g.globalCompositeOperation = "lighter";
      const pulse = 0.8 + Math.sin(p.t * 5) * 0.2;
      const glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, 36 * S * pulse);
      glow.addColorStop(0, "rgba(160,220,255,0.55)");
      glow.addColorStop(1, "rgba(80,150,255,0)");
      g.fillStyle = glow;
      g.beginPath();
      g.arc(p.x, p.y, 36 * S * pulse, 0, 6.283);
      g.fill();
      g.fillStyle = "#e8f6ff";
      for (let i = 0; i < 7; i++) {
        const a = p.t * 1.6 + (i / 7) * 6.283, d = (i === 0 ? 0 : 11 + (i % 2) * 6) * S;
        sparkleShape(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, (i === 0 ? 11 : 5.5 + (i % 3)) * S, 0.9);
      }
      g.restore();
    });

    // the boss
    if (boss && bossSprite) {
      let alpha = 1, ox = 0, oy = 0;
      if (boss.state === "dying") {
        ox = rand(-5, 5) * S; oy = rand(-5, 5) * S;
        alpha = clamp(1 - (boss.dyingT - 2.2) / 1, 0, 1);
      }
      g.save();
      g.globalAlpha = alpha;
      g.drawImage(boss.flash > 0 ? bossFlash : bossSprite, boss.x - boss.w / 2 + ox, boss.y - boss.h / 2 + oy, boss.w, boss.h);
      g.restore();
    }

    g.globalCompositeOperation = "lighter";

    // the boss's shots: glowing orange orbs
    shots.forEach((s) => {
      const grad = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 2.4);
      grad.addColorStop(0, "rgba(255,245,200,1)");
      grad.addColorStop(0.35, "rgba(255,150,60,0.9)");
      grad.addColorStop(1, "rgba(255,60,20,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(s.x, s.y, s.r * 2.4, 0, 6.283);
      g.fill();
    });

    // your lasers
    lasers.forEach((l) => {
      g.lineCap = "round";
      g.strokeStyle = "rgba(110,190,255,0.9)";
      g.lineWidth = 4 * S;
      g.beginPath();
      g.moveTo(l.x, l.y);
      g.lineTo(l.x - l.vx * 0.022, l.y - l.vy * 0.022);
      g.stroke();
      g.strokeStyle = "rgba(235,248,255,1)";
      g.lineWidth = 1.6 * S;
      g.stroke();
    });

    // sparks, smoke and explosions
    parts.forEach((p) => {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.type === "spark") {
        g.fillStyle = "rgba(" + p.color + "," + a + ")";
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, 6.283); g.fill();
      } else if (p.type === "ember") {
        g.fillStyle = "rgba(255," + Math.round(90 + 120 * a) + ",40," + a * 0.9 + ")";
        g.beginPath(); g.arc(p.x, p.y, p.size * a, 0, 6.283); g.fill();
      } else if (p.type === "ring") {
        g.strokeStyle = "rgba(255,200,140," + a * 0.8 + ")";
        g.lineWidth = 2.5 * S;
        g.beginPath(); g.arc(p.x, p.y, p.size * (1 - a) + 4, 0, 6.283); g.stroke();
      } else if (p.type === "flash") {
        const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        grad.addColorStop(0, "rgba(255,250,230," + a + ")");
        grad.addColorStop(1, "rgba(255,160,60,0)");
        g.fillStyle = grad;
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, 6.283); g.fill();
      }
    });
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    parts.forEach((p) => {                                    // smoke is dark, so it is drawn normally
      if (p.type !== "smoke") return;
      const a = clamp(p.life / p.max, 0, 1);
      g.fillStyle = "rgba(60,60,70," + a * 0.5 + ")";
      g.beginPath(); g.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, 6.283); g.fill();
    });
  }

  // the parts of the screen made of ordinary page elements (ship picture and bars)
  let labelSet = false;
  function syncDom() {
    if (mode === "gate") {
      player.x = player.tx = W / 2;
      player.y = player.ty = H * 0.84 + Math.sin(bgT * 2) * 8;
    }
    const tilt = clamp(player.vx / 1300, -1, 1) * 16;
    shipEl.style.transform = "translate(" + (player.x - shipImgW * SHIP_CX) + "px," + (player.y - shipImgH * SHIP_CY) + "px) rotate(" + tilt + "deg)";
    shipEl.classList.toggle("is-blink", invuln > 0 && Math.floor(invuln * 10) % 2 === 0);

    const rapidOn = rapidTimer > 0;
    el.rapid.hidden = !rapidOn || mode !== "playing";
    if (rapidOn && !labelSet) { labelSet = true; el.rapidLabel.textContent = say("Rapid fire: hold right click", "Rapid fire active"); }
    if (rapidOn) el.rapidFill.style.width = (100 * rapidTimer / CFG.rapidSeconds) + "%";
    if (boss) el.bossFill.style.width = clamp(100 * boss.hp / boss.max, 0, 100) + "%";
  }

  // =====================================================
  //  Winning, losing and the screens in between
  // =====================================================
  function best() { try { return parseInt(localStorage.getItem("vanity-best") || "0", 10) || 0; } catch (e) { return 0; } }
  function saveBest() { try { if (score > best()) localStorage.setItem("vanity-best", String(Math.round(score))); } catch (e) {} }
  function markDone() { try { localStorage.setItem("vanity-intro", "done"); } catch (e) {} }

  function win() {
    mode = "ended";
    score += lives * 200 + 1000;
    updateScore();
    saveBest();
    markDone();
    sfx("win");
    stopSong(2500);
    el.rapid.hidden = true;
    el.warning.hidden = true;
    el.endTitle.textContent = "Mission complete";
    el.endTitle.classList.remove("is-bad");
    el.endText.textContent = "Hostile vessel destroyed. Score " + Math.round(score) + ". Best " + best() + ". The site is yours, pilot.";
    el.enter.hidden = false;
    el.retry.hidden = true;
    el.endSkip.hidden = true;
    el.end.hidden = false;
    el.enter.focus();
  }

  function lose() {
    mode = "ended";
    saveBest();
    sfx("gameOver");
    stopSong(1500);
    shipEl.hidden = true;
    el.rapid.hidden = true;
    el.warning.hidden = true;
    el.endTitle.textContent = "Ship destroyed";
    el.endTitle.classList.add("is-bad");
    el.endText.textContent = bossReached
      ? "The boss got you. Retry starts again from the boss fight."
      : "The asteroids won this round. Try again, pilot.";
    el.enter.hidden = true;
    el.retry.hidden = false;
    el.endSkip.hidden = false;
    el.end.hidden = false;
    el.retry.focus();
  }

  function startRun(fromBoss) {
    fromBoss = !!fromBoss && bossReached;
    mode = "playing";
    paused = false;
    lives = CFG.lives;
    invuln = 1.5;
    rapidTimer = 0;
    shake = 0;
    clock = 0;
    nextRock = 1.2;
    flags = {};
    boss = null;
    lasers = []; rocks = []; shots = []; parts = []; pickups = [];
    score = 0;
    if (fromBoss) {                                   // retry at the boss: skip the asteroids and the siren
      clock = CFG.bossAt;
      flags = { row: 1, vee: 1, pu1: 1, siren: 1, h1: 1, moved: 1, nudge: 1, fired: 1, firstKill: 1, h4: 1 };
      score = checkpointScore;
    } else {
      checkpointScore = 0;
    }
    updateLives();
    updateScore();
    updateMuteButton();
    lastMuted = siteMuted();
    el.gate.hidden = true;
    el.end.hidden = true;
    el.hud.hidden = false;
    el.hints.hidden = false;
    el.bossBar.hidden = true;
    el.warning.hidden = true;
    shipEl.hidden = false;
    hintShown = "";
    player.x = player.tx = W / 2;
    player.y = player.ty = H * 0.78;
    startSong(fromBoss && songSrc === CFG.song ? CFG.bossAt - 3 : 0);
    if (fromBoss) {
      flags.bossSpawned = true;
      spawnBoss();
      checkpointScore = score;
    }
  }

  // =====================================================
  //  The loop, and opening and closing the game
  // =====================================================
  let raf = 0, lastT = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    bgT += dt;
    if (mode === "playing" && !paused) {
      const steps = Math.max(1, Math.round(debug.timeScale));      // (the test robot can speed time up)
      for (let i = 0; i < steps; i++) { if (mode === "playing") update(dt); }
      if (boss && boss.state === "fighting" && !flags.bossCheckpoint) { flags.bossCheckpoint = true; checkpointScore = score; }
    }
    draw();
    syncDom();
  }

  function open(opts) {
    opts = opts || {};
    root.classList.remove("is-leaving");
    root.classList.add("is-open");
    if (window.siteAudio) window.siteAudio.pause();                // the site's own music steps aside
    resize();
    prepareAssets();
    mode = "gate";
    paused = false;
    shipEl.hidden = false;
    el.hud.hidden = true;
    el.hints.hidden = true;
    el.end.hidden = true;
    el.gate.hidden = false;
    boss = null; lasers = []; rocks = []; shots = []; parts = []; pickups = [];
    updateMuteButton();
    cancelAnimationFrame(raf);
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
    if (opts.gate === false) launch(); else el.launch.focus();
  }

  function launch() {
    initAudio();                                                    // must happen right after a click or tap
    startRun(false);
  }

  function close() {
    markDone();
    mode = "closed";
    stopSong(500);
    root.classList.add("is-leaving");
    setTimeout(() => {
      root.classList.remove("is-open", "is-leaving");
      document.documentElement.classList.remove("gate-pending");
      cancelAnimationFrame(raf);
      if (actx) newBus();
      if (window.siteAudio) window.siteAudio.resume();
    }, 650);
  }

  // =====================================================
  //  Mouse, touch and buttons
  // =====================================================
  function pointer(e) {
    touchMode = e.pointerType === "touch";
    const x = e.clientX, y = e.clientY - (touchMode ? 70 * S : 0);   // on a phone the ship floats above your finger
    if (mode === "playing" || mode === "gate") {
      travel += Math.hypot(x - player.tx, y - player.ty) * (travel < 5000 ? 1 : 0);
      player.tx = x;
      player.ty = y;
    }
    leftDown = (e.buttons & 1) !== 0;
    rightDown = (e.buttons & 2) !== 0;
  }
  root.addEventListener("pointermove", pointer);
  root.addEventListener("pointerup", pointer);
  root.addEventListener("pointercancel", () => { leftDown = rightDown = false; });
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    pointer(e);
    if (mode === "playing" && !paused && e.button === 0 && player.fireCd <= 0.12) fireSingle();
  });
  root.addEventListener("contextmenu", (e) => e.preventDefault());   // so right click can be used as a fire button

  el.launch.addEventListener("click", launch);
  el.gateSkip.addEventListener("click", close);
  el.skip.addEventListener("click", close);
  el.endSkip.addEventListener("click", close);
  el.enter.addEventListener("click", close);
  el.retry.addEventListener("click", () => startRun(true));
  el.mute.addEventListener("click", () => { if (window.siteAudio) window.siteAudio.toggle(); });

  // switching to another tab pauses the mission, so you can't get shot while away
  document.addEventListener("visibilitychange", () => {
    if (mode !== "playing") return;
    if (document.hidden) {
      paused = true;
      song.pause();
      if (actx) actx.suspend();
    } else {
      paused = false;
      invuln = Math.max(invuln, 2);
      if (actx) actx.resume();
      if (!siteMuted()) song.play().catch(() => {});
    }
  });
  window.addEventListener("resize", () => { if (root.classList.contains("is-open") || document.documentElement.classList.contains("gate-pending")) resize(); });

  // a handle for the rest of the site (the Play button), and for testing
  window.VanityGame = {
    open: open,
    close: close,
    debug: debug,
    state: () => ({ mode: mode, clock: clock, lives: lives, score: score, rapid: rapidTimer, bossHp: boss ? boss.hp : null, bossState: boss ? boss.state : null,
                    phase: boss ? boss.phase : null, rocks: rocks.length, shots: shots.length, lasers: lasers.length, pickups: pickups.length,
                    song: { src: songSrc, time: song.currentTime, paused: song.paused, volume: song.volume }, player: { x: player.x, y: player.y } }),
    jump: (t) => {                                  // testing: skip ahead in the mission
      clock = t;
      if (t > 56) flags.pu1 = 1;
      if (t > 62) flags.row = 1;
      if (t > 82) flags.vee = 1;
      if (t > CFG.sirenAt) flags.siren = 1;
    },
    world: () => ({                                  // testing: where everything is (so a robot can play)
      W: W, H: H,
      rocks: rocks.map((r) => ({ x: r.x, y: r.y, r: r.r, vy: r.vy })),
      shots: shots.map((q) => ({ x: q.x, y: q.y, vx: q.vx, vy: q.vy })),
      pickups: pickups.map((p) => ({ x: p.x, y: p.y })),
      boss: boss ? { x: boss.x, y: boss.y, w: boss.w, h: boss.h, state: boss.state } : null
    })
  };

  // if this visit begins with the gate, show it right away
  resize();
  if (document.documentElement.classList.contains("gate-pending")) open({ gate: true });
})();
