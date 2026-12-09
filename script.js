// =====================================================
//  Setup: two canvases and a few page elements
// =====================================================
const skyCanvas = document.getElementById("sky");
const fxCanvas  = document.getElementById("fx");
const sky = skyCanvas.getContext("2d");
const fx  = fxCanvas.getContext("2d");

const logo    = document.querySelector(".logo");
const shipEl  = document.querySelector(".ship");
const wordBox = document.querySelector(".word-wrap");
const linksEl = document.querySelector(".links");
const rocket  = document.querySelector(".rocket");

// True if the person asked their device for less motion
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// True while the game (the mission) is on screen. The site's own effects rest meanwhile.
let gameOpen = document.documentElement.classList.contains("gate-pending");

// Make each canvas exactly as big as the window (and sharp on high-DPI screens)
function fitCanvas(canvas, ctx) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width  = Math.round(window.innerWidth  * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function resize() {
  fitCanvas(skyCanvas, sky);
  fitCanvas(fxCanvas, fx);
}
window.addEventListener("resize", resize);
resize();

let time = 0;   // seconds since the page loaded

// =====================================================
//  The star shape (used everywhere, a little different each time)
// =====================================================
// Draws a 4-pointed star.
//   r     = how far each point reaches
//   pinch = how thick the points are (0.08 = needle thin, 0.30 = chunky)
//   rot   = tilt in radians
//   glow  = whether to give it a soft glow
function sparkle(ctx, x, y, r, alpha, pinch, rot, glow) {
  if (r <= 0.1) return;
  const c = r * pinch;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "white";
  if (glow) {
    ctx.shadowColor = "white";
    ctx.shadowBlur = r;
  }
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo( c, -c,  r, 0);
  ctx.quadraticCurveTo( c,  c,  0, r);
  ctx.quadraticCurveTo(-c,  c, -r, 0);
  ctx.quadraticCurveTo(-c, -c,  0, -r);
  ctx.fill();
  ctx.restore();
}

// A random thickness and tilt, so stars are the same kind of shape but never identical
function randomPinch() { return 0.10 + Math.random() * 0.18; }
function randomTilt()  { return (Math.random() - 0.5) * 0.9; }

// =====================================================
//  Background: twinkling stars + shooting stars
// =====================================================
const stars = [];
for (let i = 0; i < 170; i++) {
  stars.push({
    x: Math.random(),                       // 0 to 1 = fraction of the screen width
    y: Math.random(),                       // 0 to 1 = fraction of the screen height
    r: 0.4 + Math.random() * 1.3,           // size in pixels
    speed: 0.5 + Math.random() * 2,         // twinkle speed
    phase: Math.random() * Math.PI * 2,     // so they don't all twinkle together
    pointy: Math.random() < 0.15,           // 15% are drawn as 4-pointed stars instead of dots
    pinch: randomPinch(),
    tilt: randomTilt()
  });
}

const meteors = [];
let nextMeteor = 2;   // seconds until the next shooting star

function spawnMeteor() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fromTop = Math.random() < 0.5;
  meteors.push({
    x: fromTop ? w * (0.2 + Math.random() * 0.8) : w + 20,
    y: fromTop ? -20 : h * Math.random() * 0.5,
    vx: -(350 + Math.random() * 250),   // pixels per second, going left
    vy: 300 + Math.random() * 200       // pixels per second, going down
  });
}

function drawSky(dt) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const t = calm ? 0 : time;            // calm mode: stars stand still
  sky.clearRect(0, 0, w, h);

  // Stars
  sky.fillStyle = "white";
  stars.forEach((s) => {
    const twinkle = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
    const x = s.x * w;
    const y = ((s.y + t * 0.004 * s.r) % 1) * h;   // drift down slowly, wrap at the bottom

    if (s.pointy) {
      sparkle(sky, x, y, s.r * 3.2, twinkle, s.pinch, s.tilt, false);
    } else {
      sky.globalAlpha = twinkle;
      sky.beginPath();
      sky.arc(x, y, s.r, 0, Math.PI * 2);
      sky.fill();
    }
  });
  sky.globalAlpha = 1;
  if (calm) return;

  // Shooting stars
  nextMeteor -= dt;
  if (nextMeteor <= 0) {
    spawnMeteor();
    nextMeteor = 3 + Math.random() * 5;
  }

  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    const tailX = m.x - m.vx * 0.18;   // the tail trails behind the head
    const tailY = m.y - m.vy * 0.18;
    const g = sky.createLinearGradient(m.x, m.y, tailX, tailY);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");

    sky.strokeStyle = g;
    sky.lineWidth = 2;
    sky.lineCap = "round";
    sky.beginPath();
    sky.moveTo(m.x, m.y);
    sky.lineTo(tailX, tailY);
    sky.stroke();

    if (m.x < -200 || m.y > h + 200) meteors.splice(i, 1);   // off screen, forget it
  }
}

// =====================================================
//  Where the logo's artwork really is
// =====================================================
// Your logo images have empty space (and faint thin lines) around the artwork. These numbers say
// where the SOLID artwork is: the V, its flame and the letters (u: 0 = left edge, 1 = right edge. v: 0 = top, 1 = bottom).
// Measured from your current images. If you change ship.png or anity.png, ask me to remeasure.
const SHIP_ART = { u0: 0.297, u1: 0.708, v0: 0.142, v1: 0.775 };
const WORD_ART = { u0: 0.235, u1: 0.960, v0: 0.143, v1: 0.779 };

// The rectangle that tightly wraps the visible logo (the V, the flame and the word)
function logoArtBox() {
  const s = shipEl.getBoundingClientRect();
  const w = wordBox.getBoundingClientRect();
  const left   = Math.min(s.left + s.width  * SHIP_ART.u0, w.left + w.width  * WORD_ART.u0);
  const right  = Math.max(s.left + s.width  * SHIP_ART.u1, w.left + w.width  * WORD_ART.u1);
  const top    = Math.min(s.top  + s.height * SHIP_ART.v0, w.top  + w.height * WORD_ART.v0);
  const bottom = Math.max(s.top  + s.height * SHIP_ART.v1, w.top  + w.height * WORD_ART.v1);
  return { left: left, top: top, width: right - left, height: bottom - top };
}

// =====================================================
//  Front layer: logo sparkles + orbiting stars
// =====================================================

// ----- Sparkles that pop up on the logo -----
// Spots on the artwork, measured from your images.
// [u, v]: u = 0 is the left edge and 1 the right edge, v = 0 is the top and 1 the bottom.
const WORD_SPOTS = [
  [0.69, 0.529], [0.242, 0.615], [0.703, 0.155], [0.427, 0.335], [0.948, 0.349], [0.662, 0.766],
  [0.475, 0.612], [0.898, 0.613], [0.756, 0.346], [0.305, 0.457], [0.54, 0.46], [0.845, 0.47],
  [0.773, 0.682], [0.625, 0.357], [0.6, 0.624], [0.408, 0.516], [0.794, 0.573], [0.697, 0.426],
  [0.447, 0.428], [0.317, 0.551], [0.598, 0.531], [0.344, 0.372], [0.545, 0.375], [0.823, 0.391],
  [0.907, 0.418], [0.517, 0.536], [0.327, 0.629], [0.674, 0.604], [0.606, 0.431], [0.376, 0.451],
  [0.414, 0.582], [0.69, 0.348], [0.468, 0.49], [0.55, 0.59], [0.84, 0.534], [0.462, 0.551],
  [0.719, 0.478], [0.776, 0.626], [0.262, 0.561], [0.352, 0.508], [0.892, 0.365], [0.745, 0.4],
  [0.463, 0.376], [0.622, 0.483]
];
const SHIP_SPOTS = [
  [0.54, 0.33], [0.501, 0.653], [0.307, 0.159], [0.699, 0.156], [0.473, 0.486], [0.383, 0.303],
  [0.639, 0.261], [0.504, 0.22], [0.447, 0.384], [0.554, 0.426], [0.386, 0.21], [0.519, 0.563],
  [0.464, 0.299], [0.611, 0.327], [0.568, 0.262], [0.641, 0.191], [0.537, 0.491], [0.508, 0.382],
  [0.422, 0.255], [0.329, 0.213], [0.579, 0.376], [0.48, 0.43]
];

const sparkles = [];
let nextSparkle = 1;

function drawSparkles(dt) {
  nextSparkle -= dt;
  if (nextSparkle <= 0) {
    nextSparkle = 0.25 + Math.random() * 0.45;
    const onShip = Math.random() < 0.3;                 // 3 in 10 land on the V
    const list = onShip ? SHIP_SPOTS : WORD_SPOTS;
    const spot = list[Math.floor(Math.random() * list.length)];
    sparkles.push({
      el: onShip ? shipEl : wordBox,
      u: spot[0],
      v: spot[1],
      size: 9 + Math.random() * 10,
      pinch: randomPinch(),
      tilt: randomTilt(),
      age: 0,
      life: 0.9 + Math.random() * 0.7                   // seconds it lives
    });
  }

  for (let i = sparkles.length - 1; i >= 0; i--) {
    const s = sparkles[i];
    s.age += dt;
    if (s.age >= s.life) { sparkles.splice(i, 1); continue; }
    const box = s.el.getBoundingClientRect();           // current position (follows the floating logo)
    const pulse = Math.sin((s.age / s.life) * Math.PI); // grows 0 to 1, then shrinks back to 0
    sparkle(fx, box.left + box.width * s.u, box.top + box.height * s.v, s.size * pulse, pulse, s.pinch, s.tilt, true);
  }
}

// ----- Rings of dots that circle around something -----
const orbits = [];

// Measures an oval's outline, so dots can be spaced EXACTLY evenly along it
function ovalTable(rx, ry) {
  const N = 240;                     // how finely we measure the outline
  const ts = [0], cum = [0];
  let len = 0, px = rx, py = 0;
  for (let i = 1; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    len += Math.hypot(x - px, y - py);
    ts.push(t);
    cum.push(len);
    px = x;
    py = y;
  }
  return { ts: ts, cum: cum, perimeter: len };
}

// The spot on the oval that is `s` pixels along its outline
function pointOnOval(table, s, cx, cy, rx, ry) {
  let lo = 0, hi = table.cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table.cum[mid] <= s) lo = mid; else hi = mid;
  }
  const seg = table.cum[hi] - table.cum[lo];
  const k = seg > 0 ? (s - table.cum[lo]) / seg : 0;
  const t = table.ts[lo] + (table.ts[hi] - table.ts[lo]) * k;
  return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
}

// target  = an element to circle, or a function that returns a box {left, top, width, height}
// options = any of these (all optional):
//   gap      px between the target's edge and the ring
//   scale    stretches the ring (1 = hugs the target, 1.3 = 30% wider and taller)
//   spacing  px between neighbouring dots (smaller = more dots, tighter ring)
//   size     dot radius in px (every dot is the same size and the same brightness)
//   speed    the dots' final, calm speed in px per second
//   burst    how many times faster they start (5 = five times the calm speed)
//   settle   seconds they take to slow down and fall into the neat ring
//   scatter  how far out (px) the dots start, before they drift in
//   duration ms before it stops by itself (leave out to run until you call the returned stop function)
function startOrbit(target, options) {
  const o = Object.assign(
    { gap: 10, scale: 1, spacing: 12, size: 2, speed: 260, burst: 5, settle: 2, scatter: 100, duration: 0 },
    options
  );
  const orbit = { target: target, o: o, age: 0, phase: 0, alpha: 0, fading: false, count: 0, dots: [] };
  orbits.push(orbit);
  if (o.duration) setTimeout(() => { orbit.fading = true; }, o.duration);
  return () => { orbit.fading = true; };
}

function drawOrbits(dt) {
  for (let i = orbits.length - 1; i >= 0; i--) {
    const orbit = orbits[i];
    const o = orbit.o;

    orbit.alpha += (orbit.fading ? -dt : dt) * 2;      // fade in or out over half a second
    orbit.alpha = Math.min(orbit.alpha, 1);
    if (orbit.fading && orbit.alpha <= 0) { orbits.splice(i, 1); continue; }

    const box = (typeof orbit.target === "function") ? orbit.target() : orbit.target.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const rx = (box.width  / 2) * o.scale + o.gap;
    const ry = (box.height / 2) * o.scale + o.gap;

    const table = ovalTable(rx, ry);
    if (!orbit.count) {
      orbit.count = Math.max(8, Math.round(table.perimeter / o.spacing));
      for (let k = 0; k < orbit.count; k++) {
        orbit.dots.push({
          drift: Math.random() - 0.5,             // how far along the ring it starts from its own slot
          out: Math.random() * o.scatter          // how far outside the ring it starts
        });
      }
    }

    // The speed ramp: p goes from 0 to 1 while the ring settles, quickly at first, then gently.
    orbit.age += dt;
    const x = Math.min(orbit.age / o.settle, 1);
    const p = 1 - Math.pow(1 - x, 3);
    const speedNow = o.speed * (1 + (o.burst - 1) * (1 - p));             // fast at the start, calm at the end
    orbit.phase = (orbit.phase + (speedNow / table.perimeter) * dt) % 1;  // every dot moves together

    fx.save();
    fx.fillStyle = "white";
    fx.globalAlpha = Math.max(orbit.alpha, 0);                           // the same brightness for every dot
    fx.beginPath();
    for (let k = 0; k < orbit.count; k++) {
      const dot = orbit.dots[k];
      // Early on a dot wanders away from its slot. As p reaches 1 it lands exactly in it.
      const f = (((k / orbit.count + dot.drift * (1 - p) + orbit.phase) % 1) + 1) % 1;
      const pt = pointOnOval(table, f * table.perimeter, cx, cy, rx, ry);
      let px = pt[0], py = pt[1];
      const push = dot.out * (1 - p);                                     // starts outside, drifts in
      if (push > 0.01) {
        const dx = px - cx, dy = py - cy, len = Math.hypot(dx, dy) || 1;
        px += (dx / len) * push;
        py += (dy / len) * push;
      }
      fx.moveTo(px + o.size, py);
      fx.arc(px, py, o.size, 0, Math.PI * 2);
    }
    fx.fill();
    fx.restore();
  }
}

// =====================================================
//  The loop: runs about 60 times a second
// =====================================================
let last = performance.now();

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.1);   // seconds since the last frame
  last = now;
  time += dt;

  if (!gameOpen) {
    drawSky(dt);

    fx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (!calm) drawSparkles(dt);
    drawOrbits(dt);
  }

  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// =====================================================
//  Sound: background music + a little tick on hover
// =====================================================
// Browsers keep websites silent until the visitor clicks or taps something.
// So the music starts on the first click/tap anywhere (or on the sound button).

const PLAYLIST = ["audio/Sunless_Horizon.mp3", "audio/Forever_Still.mp3"];   // played in this order, forever
const MUSIC_VOLUME = 0.5;            // 0 = silent, 1 = full volume
const HOVER_SOUND_FILE = "";         // e.g. "audio/hover.mp3" once you have one. Empty = the built-in tick

const soundBtn  = document.getElementById("soundBtn");

const music = new Audio();
music.preload = "auto";
let trackNumber = 0;
let started = false;       // has the music begun at least once?
let interacted = false;    // has the visitor clicked or tapped yet?
let muted = false;         // remembered between visits
try { muted = localStorage.getItem("vanity-muted") === "1"; } catch (e) {}

function saveMuted() {
  try { localStorage.setItem("vanity-muted", muted ? "1" : "0"); } catch (e) {}
}

function loadTrack(n) {
  trackNumber = n % PLAYLIST.length;     // after the last song, go back to the first
  music.src = PLAYLIST[trackNumber];
}
loadTrack(0);

// When a song ends, load the next one and carry on
music.addEventListener("ended", () => {
  if (muted) return;
  loadTrack(trackNumber + 1);
  music.volume = MUSIC_VOLUME;
  music.play().catch(() => {});
});

// Smoothly change the volume (a newer fade cancels an older one)
let fadeId = 0;
function fadeMusic(target, ms, done) {
  const id = ++fadeId;
  const from = music.volume;
  const t0 = performance.now();
  function step(now) {
    if (id !== fadeId) return;
    const k = Math.max(0, Math.min((now - t0) / ms, 1));        // always between 0 and 1
    music.volume = Math.max(0, Math.min(1, from + (target - from) * k));
    if (k < 1) requestAnimationFrame(step);
    else if (done) done();
  }
  requestAnimationFrame(step);
}

function playMusic() {
  if (music.paused) music.volume = 0;
  music.play().then(() => {
    started = true;
    fadeMusic(MUSIC_VOLUME, 1500);
    updateSoundUi();
  }).catch(() => {});                    // blocked for now: we'll try again on the next click
}

function stopMusic() {
  fadeMusic(0, 400, () => music.pause());
}

let txReady = false;       // becomes true once the transmission code further down has started

function updateSoundUi() {
  soundBtn.classList.toggle("is-muted", muted);
  soundBtn.classList.toggle("is-playing", started && !muted);
  soundBtn.setAttribute("aria-pressed", String(!muted));
  soundBtn.setAttribute("aria-label", muted ? "Turn music on" : "Turn music off");
  if (txReady && calm) showStaticTransmission();   // calm mode: no typing, just keep the message up to date
}
updateSoundUi();

// First click, tap or key press anywhere: start the music
function onFirstGesture() {
  interacted = true;
  if (!muted && !started && !gameOpen) playMusic();
}
["click", "touchend", "keydown"].forEach((name) => {
  document.addEventListener(name, onFirstGesture);
});

// The sound button: music on / off
function toggleSound() {
  interacted = true;
  if (!muted && started) {
    muted = true;
    saveMuted();
    stopMusic();
  } else {
    muted = false;
    saveMuted();
    playMusic();
  }
  updateSoundUi();
}
soundBtn.addEventListener("click", (e) => {
  e.stopPropagation();                   // so the "first gesture" code above doesn't also run
  toggleSound();
});

// A handle for the game (game.js): it lets the game pause the site's music, hand it back, and share the mute choice.
window.siteAudio = {
  isMuted: () => muted,
  toggle: () => {
    if (gameOpen) {                      // while the game is open, the game plays its own music
      muted = !muted;
      saveMuted();
      updateSoundUi();
    } else {
      toggleSound();
    }
  },
  pause: () => {
    gameOpen = true;
    fadeId++;                            // cancel any fade in progress
    music.pause();
  },
  resume: () => {
    gameOpen = false;
    if (!muted && interacted) playMusic(); else updateSoundUi();
  }
};

// The Play button opens the game
document.querySelectorAll(".play-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (window.VanityGame) window.VanityGame.open({ gate: false });
  });
});

// Pause when the visitor switches to another tab, carry on when they come back
let resumeAfterHidden = false;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (!music.paused) { resumeAfterHidden = true; music.pause(); }
  } else if (resumeAfterHidden && !muted) {
    resumeAfterHidden = false;
    music.play().catch(() => {});
  }
});

// A short "tick" when you hover a button. No sound file needed: the browser makes it.
let audioCtx = null;
function hoverTick() {
  if (muted || !interacted) return;

  if (HOVER_SOUND_FILE) {
    const s = new Audio(HOVER_SOUND_FILE);
    s.volume = 0.6;
    s.play().catch(() => {});
    return;
  }

  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1800, now);                        // starts high...
    osc.frequency.exponentialRampToValueAtTime(700, now + 0.05);    // ...drops quickly: a "tick"
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.15, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  } catch (e) {}
}

// =====================================================
//  Incoming transmissions: messages typed out at the bottom-left
// =====================================================
// The messages live in the page itself (the <ul id="txList"> in index.html), so to change them
// or add a new one, edit that list. This code only reads it and types the messages out.
const txBox  = document.getElementById("txBox");
const txText = document.getElementById("txText");

// Shown first, until the music is on (or the visitor has muted it)
const AUDIO_PROMPT = { text: "Click anywhere to enable audio", link: "", audio: true };
const txMessages = [AUDIO_PROMPT];
document.querySelectorAll("#txList li").forEach((li) => {
  txMessages.push({ text: li.textContent.trim(), link: li.dataset.link || "" });
});

// "mail" and "youtube" reuse the addresses of the two buttons, so each address lives in only one place
function resolveLink(name) {
  if (name === "mail")    return document.getElementById("linkMail").getAttribute("href");
  if (name === "youtube") return document.getElementById("linkYoutube").getAttribute("href");
  return name;                      // a full web address, or empty for "no link"
}

function setLink(name) {
  const url = resolveLink(name);
  txText.removeAttribute("target");
  txText.removeAttribute("rel");
  if (!url) { txText.removeAttribute("href"); return; }
  txText.setAttribute("href", url);
  if (url.startsWith("http")) {     // web pages open in a new tab, email opens the mail app
    txText.setAttribute("target", "_blank");
    txText.setAttribute("rel", "noopener");
  }
}

const TYPE_MS = 32;                 // time between letters
const HOLD_MS = 6500;               // how long a finished message stays up
let txIndex = -1;
let txHover = false;                // hovering a message freezes the timer
txBox.addEventListener("pointerenter", () => { txHover = true; });
txBox.addEventListener("pointerleave", () => { txHover = false; });

function pickMessage() {
  for (let i = 0; i < txMessages.length; i++) {
    txIndex = (txIndex + 1) % txMessages.length;
    const m = txMessages[txIndex];
    if (m.audio && (started || muted)) continue;   // the audio prompt is only for visitors who haven't started the music
    return m;
  }
  return txMessages[1] || txMessages[0];
}

// Counts down `ms`, but stands still while the visitor hovers the message
function wait(ms, then, cutShort) {
  let left = ms;
  (function tick() {
    if (!txHover) left -= 100;
    if (left <= 0 || (cutShort && cutShort())) then();
    else setTimeout(tick, 100);
  })();
}

function playTransmission() {
  const m = pickMessage();
  setLink(m.link);
  txText.textContent = "";
  let n = 0;
  (function type() {
    n++;
    txText.textContent = m.text.slice(0, n);
    if (n < m.text.length) { setTimeout(type, TYPE_MS); return; }
    // fully typed: leave it up for a while (the audio prompt leaves early once the music starts)
    wait(HOLD_MS, () => {
      txBox.classList.add("tx-out");
      setTimeout(() => { txBox.classList.remove("tx-out"); playTransmission(); }, 450);
    }, () => m.audio && (started || muted));
  })();
}

// Calm mode (reduced motion): no typing and no rotating, just one message
function showStaticTransmission() {
  const m = (!started && !muted) ? AUDIO_PROMPT : (txMessages[1] || AUDIO_PROMPT);
  setLink(m.link);
  txText.textContent = m.text;
}

txReady = true;
if (calm) showStaticTransmission();
else playTransmission();

// =====================================================
//  Triggers
// =====================================================

// Every 25 seconds: a ring of dots circles the logo for 5 seconds
function ringOnLogo() {
  if (document.hidden || calm || gameOpen) return;
  // On a narrow screen the ring has less room, so it hugs the logo more closely
  const art = logoArtBox();
  const scale = Math.max(1, Math.min(1.3, (window.innerWidth - 40) / (art.width + 20)));
  startOrbit(logoArtBox, { gap: 10, scale: scale, spacing: 11, size: 2.2, speed: 260, burst: 6, settle: 2.6, scatter: 160, duration: 5000 });
}
setTimeout(ringOnLogo, 3000);        // first ring after 3 s so you can see it (delete this line later)
setInterval(ringOnLogo, 25000);

// While you hover a button: a ring of dots circles it, with a little tick
document.querySelectorAll(".icon-btn").forEach((btn) => {
  let stop = null;
  btn.addEventListener("pointerenter", () => {
    if (!stop) {
      stop = startOrbit(btn, { gap: 5, spacing: 9, size: 1.8, speed: 170, burst: 4, settle: 0.8, scatter: 30 });
      hoverTick();
    }
  });
  btn.addEventListener("pointerleave", () => {
    if (stop) { stop(); stop = null; }
  });
});

// =====================================================
//  The rocket: crosses the screen every 10 seconds, never over the logo
// =====================================================

// The parts of the page the rocket must stay away from
function keepClearBoxes() {
  // 1) The logo, the tagline and the buttons
  const art = logoArtBox();
  let left = art.left, right = art.left + art.width, bottom = art.top + art.height;
  document.querySelectorAll(".icon-btn").forEach((btn) => {
    const r = btn.getBoundingClientRect();
    left   = Math.min(left, r.left);
    right  = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  });
  const boxes = [{ left: left, right: right, top: art.top, bottom: bottom }];

  // 2) The astronaut's patch of sky (its resting spot, plus room for its circle)
  const astro = document.querySelector(".astronaut");
  const cs = getComputedStyle(astro);
  const ax = parseFloat(cs.left);
  const ay = parseFloat(cs.top);
  const room = 60;
  boxes.push({ left: ax - room, right: ax + astro.offsetWidth + room,
               top: ay - room, bottom: ay + astro.offsetHeight + room });

  return boxes;
}

// Walks along a flight path and checks that it never enters any keep-clear box
function pathIsClear(sx, sy, ex, ey, boxes, margin) {
  const steps = 80;
  for (let i = 0; i <= steps; i++) {
    const x = sx + (ex - sx) * i / steps;
    const y = sy + (ey - sy) * i / steps;
    for (const b of boxes) {
      if (x > b.left - margin && x < b.right + margin &&
          y > b.top - margin && y < b.bottom + margin) {
        return false;
      }
    }
  }
  return true;
}

// Tries random flights until one stays clear. Returns null if it can't find one.
function pickRocketPath(len) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const boxes = keepClearBoxes();
  const margin = len / 2 + 20;      // keep the whole rocket clear, not just its middle
  const off = len + 60;             // start and finish this far outside the screen

  // random number between a and b, kept inside the screen
  const between = (a, b) => a + Math.random() * (b - a);
  const keep = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  for (let tries = 0; tries < 150; tries++) {
    let sx, sy, ex, ey;
    if (Math.random() < 0.5) {
      // sideways flight, drifting up or down a little
      const leftToRight = Math.random() < 0.5;
      sx = leftToRight ? -off : w + off;
      ex = leftToRight ? w + off : -off;
      sy = h * between(0.08, 0.92);
      ey = keep(sy + h * between(-0.2, 0.2), h * 0.08, h * 0.92);
    } else {
      // upward or downward flight, drifting left or right a little
      const up = Math.random() < 0.5;
      sy = up ? h + off : -off;
      ey = up ? -off : h + off;
      sx = w * between(0.04, 0.96);
      ex = keep(sx + w * between(-0.15, 0.15), w * 0.04, w * 0.96);
    }
    if (pathIsClear(sx, sy, ex, ey, boxes, margin)) {
      return { sx: sx, sy: sy, ex: ex, ey: ey };
    }
  }
  return null;
}

function flyRocket() {
  if (document.hidden || calm || gameOpen) return;

  rocket.style.display = "block";                        // show it so we can measure it
  const len = Math.max(rocket.offsetWidth, rocket.offsetHeight);
  const path = pickRocketPath(len);
  if (!path) { rocket.style.display = "none"; return; } // no safe path this time, skip

  // Turn the rocket so its nose points the way it's flying
  const angle = Math.atan2(path.ex - path.sx, -(path.ey - path.sy)) * 180 / Math.PI;

  const flight = rocket.animate(
    [
      { transform: "translate(" + path.sx + "px, " + path.sy + "px) translate(-50%, -50%) rotate(" + angle + "deg)" },
      { transform: "translate(" + path.ex + "px, " + path.ey + "px) translate(-50%, -50%) rotate(" + angle + "deg)" }
    ],
    { duration: 5000, easing: "linear" }
  );
  flight.onfinish = () => { rocket.style.display = "none"; };
}
setTimeout(flyRocket, 2000);          // first flight after 2 s (delete this line later)
setInterval(flyRocket, 10000);
