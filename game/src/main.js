// ABYSS ANGLER — a fishing game over a drowned city.
// Every cast salvages a corner of the sunken world: charge and throw,
// wait with the hook among the fish, strike on the bite, work the
// tension bar, log the catch, spend coins in the shop, fill the
// collection book, and settle the day. Canvas only, no network,
// no external assets; keyboard and mouse both play.

import { CASTS_PER_DAY, FISH_TYPES, RARITY, SHOP, START_COINS } from "./data.js";

const W = 1280;
const H = 720;
const WATER_Y = 302;          // waterline
const PANEL_X = 982;          // right-hand catch-log panel starts here
const ROD_TIP = { x: 238, y: 196 };
const DOCK_X = 168;           // where the angler stands

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ---- seeded rng so ?seed= and the screenshot scenes are stable ----
const params = new URLSearchParams(location.search);
let rngState = (Number(params.get("seed")) || 20261213) >>> 0;
function rand() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- game state ----
const S = {
  CAST: "cast", FLY: "fly", WAIT: "wait", BITE: "bite", FIGHT: "fight",
  CATCH: "catch", ESCAPE: "escape", SHOP: "shop", BOOK: "book", DAY_END: "dayEnd",
};

const game = {
  state: S.CAST,
  day: 1,
  castsLeft: CASTS_PER_DAY,
  coins: START_COINS,
  todayValue: 0,
  todayCatch: [],       // newest first
  collection: {},       // id -> { count, maxWeight }
  upgrades: { rod: 0, line: 0, bait: 0, lamp: 0 },
  power: 0,
  charging: false,
  hook: { x: ROD_TIP.x, y: ROD_TIP.y, vx: 0, vy: 0, depth: 90 },
  targetFish: null,     // the fish on the line
  caughtFish: null,
  tension: 0,
  fightProgress: 0,
  biteTimer: 0,
  waitTimer: 0,
  slackTime: 0,
  breakTime: 0,
  message: "Hold mouse / Space to charge your cast, release to throw.",
  flash: 0,             // full-screen flash for legend/mythic catches
  coinPop: 0,
  time: 0,
};

const input = { held: false, keys: new Set(), mouseX: 700 };
let overlayReturn = S.CAST;   // state to resume after shop / book

// ---- ambient fish: the living water behind every state ----
const ambient = [];
function spawnAmbient() {
  ambient.length = 0;
  for (let i = 0; i < 15; i++) {
    const type = FISH_TYPES[Math.floor(rand() * 8)]; // no legend/mythic drifters
    ambient.push({
      type,
      x: 300 + rand() * 640,
      y: WATER_Y + type.depth[0] + rand() * (type.depth[1] - type.depth[0]),
      dir: rand() < 0.5 ? -1 : 1,
      phase: rand() * Math.PI * 2,
      scale: 0.75 + rand() * 0.5,
    });
  }
}
spawnAmbient();

const bubbles = [];
for (let i = 0; i < 40; i++) {
  bubbles.push({ x: 280 + rand() * 680, y: WATER_Y + rand() * 380, r: 1 + rand() * 3, v: 12 + rand() * 26 });
}
const ripples = [];
function splash(x, strength = 1) {
  ripples.push({ x, r: 4, a: 0.85, strength });
  for (let i = 0; i < 8 * strength; i++) {
    bubbles.push({ x: x + (rand() - 0.5) * 30, y: WATER_Y + 6 + rand() * 30, r: 1 + rand() * 2.5, v: 30 + rand() * 40 });
  }
}

// ---- sound: tiny WebAudio blips, created on first input ----
let audio = null;
function beep(freq, dur = 0.09, type = "sine", gain = 0.05) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    osc.connect(g).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + dur);
  } catch { /* sound is decoration; never break the game for it */ }
}

// ---- fish picking: farther, deeper and better gear pull rarer fish ----
function pickFishType(hookX, depth) {
  const distanceBonus = clamp((hookX - 330) / 620, 0, 1);
  const depthBonus = clamp(depth / 400, 0, 1);
  let total = 0;
  const pool = FISH_TYPES.map((f) => {
    const rank = RARITY[f.rarity].rank;
    let w = f.weight;
    w *= 1 + distanceBonus * (rank - 1) * 0.55;
    w *= 1 + depthBonus * (rank - 1) * 0.8;
    if (rank >= 2) w *= 1 + game.upgrades.bait * 0.22;
    if (rank >= 4) w *= 1 + game.upgrades.lamp * 0.65;
    if (depth < f.depth[0] - 60 || depth > f.depth[1] + 60) w *= 0.12;
    total += w;
    return { fish: f, weight: w };
  });
  let r = rand() * total;
  for (const p of pool) {
    r -= p.weight;
    if (r <= 0) return p.fish;
  }
  return FISH_TYPES[0];
}

function createFish(type) {
  const t = 0.08 + rand() * 0.88;
  const weight = lerp(type.minW, type.maxW, t * t);
  const value = Math.round(lerp(type.minV, type.maxV, t) * (0.9 + rand() * 0.25));
  return {
    id: type.id, name: type.name, rarity: type.rarity, shape: type.shape,
    color: type.color, belly: type.belly, size: type.size,
    speed: type.speed, struggle: type.struggle,
    weight: Math.round(weight * 100) / 100, value,
    x: 0, y: 0, dir: -1, phase: rand() * Math.PI * 2, isNew: false,
  };
}

function setState(next, message) {
  game.state = next;
  if (message) game.message = message;
}

// ---- the cast cycle ----
function startCharge() {
  if (game.state !== S.CAST || game.castsLeft <= 0) return;
  game.charging = true;
  game.power = 0;
}

function releaseCast() {
  if (!game.charging) return;
  game.charging = false;
  game.castsLeft -= 1;
  const p = Math.max(0.25, game.power);
  game.hook.x = ROD_TIP.x;
  game.hook.y = ROD_TIP.y;
  game.hook.vx = 240 + 500 * p;
  game.hook.vy = -340 - 190 * p;
  setState(S.FLY, "The hook sails out over the drowned streets...");
  beep(520, 0.07, "triangle");
}

function updateFly(dt) {
  const h = game.hook;
  h.vy += 780 * dt;
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  if (h.y >= WATER_Y && h.vy > 0) {
    h.y = WATER_Y + 46 + h.depth * 0.4;
    h.x = clamp(h.x, 330, PANEL_X - 36);
    h.vx = h.vy = 0;
    game.waitTimer = 2.2 + rand() * 3.4 - game.upgrades.bait * 0.35;
    splash(h.x, 1.4);
    setState(S.WAIT, "Waiting for a bite... A/D move the hook, W/S change depth.");
    beep(300, 0.08, "sine");
  }
}

function updateWait(dt) {
  const h = game.hook;
  const speed = 165;
  if (input.keys.has("a") || input.keys.has("arrowleft")) h.x -= speed * dt;
  if (input.keys.has("d") || input.keys.has("arrowright")) h.x += speed * dt;
  if (input.keys.has("w") || input.keys.has("arrowup")) h.depth -= speed * dt;
  if (input.keys.has("s") || input.keys.has("arrowdown")) h.depth += speed * dt;
  h.x = clamp(h.x, 320, PANEL_X - 36);
  h.depth = clamp(h.depth, 0, 360);
  h.y = WATER_Y + 46 + h.depth;
  // a nearby drifter noses toward the hook, telegraphing the bite
  game.waitTimer -= dt;
  if (game.waitTimer <= 0) {
    const fish = createFish(pickFishType(h.x, h.depth));
    fish.x = h.x + 26;
    fish.y = h.y + 4;
    game.targetFish = fish;
    game.biteTimer = 0.95;
    splash(h.x, 1.8);
    setState(S.BITE, "!! A bite! Click or press Space to strike!");
    beep(880, 0.1, "square", 0.04);
  }
}

function strike() {
  if (game.state !== S.BITE) return;
  game.tension = 42;
  game.fightProgress = 0;
  game.slackTime = 0;
  game.breakTime = 0;
  setState(S.FIGHT, "Hold to reel, release to give line. Watch the tension!");
  beep(660, 0.08, "triangle");
}

function escapeFish(reason) {
  game.targetFish = null;
  setState(S.ESCAPE, reason + " Click or press Space to continue.");
  beep(220, 0.16, "sawtooth", 0.03);
}

// tension zones: 0-18 slack, 19-68 safe, 69-86 danger, 87-100 breaking
function updateFight(dt) {
  const fish = game.targetFish;
  if (!fish) return;
  const rodBonus = game.upgrades.rod * 0.12;
  const lineBonus = game.upgrades.line * 8;
  const struggle = fish.struggle * (0.65 + Math.sin(game.time * 4 + fish.phase) * 0.55);
  if (input.held) {
    game.tension += dt * (24 + struggle * 18 - lineBonus * 0.25);
    game.fightProgress += dt * (0.15 + rodBonus);
    fish.y -= dt * (44 + rodBonus * 95);
    fish.x += (330 - fish.x) * dt * 0.35;
  } else {
    game.tension -= dt * 30;
    game.fightProgress -= dt * 0.035;
    fish.y += dt * 20;
    fish.x += dt * 26;
  }
  if (Math.sin(game.time * 1.7 + fish.phase) > 0.82) {
    game.tension += dt * 22 * fish.struggle; // the fish surges
  }
  game.tension = clamp(game.tension, 0, 100);
  game.fightProgress = clamp(game.fightProgress, 0, 1);
  fish.x = clamp(fish.x, 300, PANEL_X - 60);
  fish.y = clamp(fish.y, WATER_Y + 16, H - 90);
  game.hook.x = fish.x - fish.size * 0.42;   // line end stays on the fish
  game.hook.y = fish.y - 4;
  if (rand() < dt * 6) bubbles.push({ x: fish.x, y: fish.y, r: 1 + rand() * 2, v: 34 });

  game.slackTime = game.tension <= 18 ? game.slackTime + dt : Math.max(0, game.slackTime - dt * 2);
  game.breakTime = game.tension > 86 ? game.breakTime + dt : Math.max(0, game.breakTime - dt * 2);
  if (game.slackTime > 1.25 + game.upgrades.line * 0.25) return escapeFish("Too slack — the fish shook the hook.");
  if (game.breakTime > 0.72 + game.upgrades.line * 0.28) return escapeFish("The line snapped under the strain!");
  if (game.fightProgress >= 1 || fish.y <= WATER_Y + 20) finishCatch();
}

function finishCatch() {
  const fish = game.targetFish;
  game.caughtFish = fish;
  game.targetFish = null;
  fish.x = 430;
  fish.y = WATER_Y - 64;    // leaping clear of the surface for the card
  game.coins += fish.value;
  game.todayValue += fish.value;
  game.todayCatch.unshift(fish);
  game.coinPop = 1;
  const known = game.collection[fish.id];
  fish.isNew = !known;
  game.collection[fish.id] = {
    count: (known?.count || 0) + 1,
    maxWeight: Math.max(known?.maxWeight || 0, fish.weight),
  };
  if (RARITY[fish.rarity].rank >= 4) game.flash = 0.55;
  splash(430, 2.2);
  setState(S.CATCH, `${fish.isNew ? "New collection entry! " : ""}Caught a ${fish.name}! Click / Space to continue.`);
  beep(784, 0.1, "triangle");
  setTimeout(() => beep(1046, 0.12, "triangle"), 90);
}

function nextCastOrDayEnd() {
  game.caughtFish = null;
  game.power = 0;
  game.tension = 0;
  game.hook.x = ROD_TIP.x;
  game.hook.y = ROD_TIP.y;
  if (game.castsLeft <= 0) {
    setState(S.DAY_END, "The light is gone. Time to settle the day.");
  } else {
    setState(S.CAST, "Hold mouse / Space to charge your cast, release to throw.");
  }
}

function nextDay() {
  game.day += 1;
  game.castsLeft = CASTS_PER_DAY;
  game.todayValue = 0;
  game.todayCatch = [];
  spawnAmbient();
  setState(S.CAST, `Day ${game.day} over the drowned city. Hold to charge your cast.`);
}

function buyUpgrade(id) {
  const item = SHOP.find((x) => x.id === id);
  const level = game.upgrades[id];
  if (!item || level >= item.maxLevel) return;
  const price = item.prices[level];
  if (game.coins < price) {
    game.message = `Not enough coins for ${item.name} (need ${price}G).`;
    beep(196, 0.1, "square", 0.03);
    return;
  }
  game.coins -= price;
  game.upgrades[id] += 1;
  game.message = `${item.name} upgraded to Lv.${game.upgrades[id]}.`;
  beep(988, 0.09, "triangle");
}

function daySummary() {
  const list = game.todayCatch;
  const heaviest = list.reduce((b, f) => (!b || f.weight > b.weight ? f : b), null);
  const rarest = list.reduce(
    (b, f) => (!b || RARITY[f.rarity].rank > RARITY[b.rarity].rank ? f : b), null);
  return { count: list.length, income: game.todayValue, heaviest, rarest };
}

// ---- drawing helpers ----
function text(str, x, y, size = 16, color = "#f8f9fa", align = "left", weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(2,11,20,0.75)";
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// one fish silhouette per shape; dir = 1 faces right, -1 faces left
function drawFish(fish, x, y, dir, scale = 1, tilt = 0, alpha = 1) {
  const size = fish.size * scale;
  const wag = Math.sin(game.time * 7 + fish.phase) * 0.16;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(dir, 1);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fish.color;
  ctx.strokeStyle = "rgba(2,11,20,0.55)";
  ctx.lineWidth = 2;
  if (fish.shape === "eel") {
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) {
      const px = -size / 2 + (size * i) / 10;
      const py = Math.sin(game.time * 5 + fish.phase + i * 0.9) * size * 0.09;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.lineWidth = size * 0.17;
    ctx.lineCap = "round";
    ctx.strokeStyle = fish.color;
    ctx.stroke();
    ctx.fillStyle = fish.belly;
    ctx.beginPath(); ctx.arc(size / 2 - 4, 0, size * 0.1, 0, Math.PI * 2); ctx.fill();
  } else if (fish.shape === "ray") {
    const flap = Math.sin(game.time * 3.2 + fish.phase) * size * 0.14;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.quadraticCurveTo(0, -size * 0.34 - flap, -size / 2, -flap * 0.4);
    ctx.quadraticCurveTo(0, size * 0.3 + flap, size / 2, 0);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size / 2, 0);
    ctx.quadraticCurveTo(-size * 0.85, size * 0.1, -size * 1.05, size * 0.3);
    ctx.lineWidth = 3; ctx.strokeStyle = fish.color; ctx.stroke();
  } else {
    const hgt = fish.shape === "beast" ? 0.52 : fish.shape === "shark" ? 0.34 : 0.42;
    // tail
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, 0);
    ctx.lineTo(-size * 0.58, -size * hgt * 0.62 + wag * size * 0.3);
    ctx.lineTo(-size * 0.52, wag * size * 0.3);
    ctx.lineTo(-size * 0.58, size * hgt * 0.62 + wag * size * 0.3);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // body
    ctx.beginPath();
    ctx.ellipse(0, 0, size / 2, size * hgt * 0.62, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // belly
    ctx.fillStyle = fish.belly;
    ctx.beginPath();
    ctx.ellipse(size * 0.06, size * hgt * 0.3, size * 0.36, size * hgt * 0.3, 0, 0, Math.PI);
    ctx.fill();
    // dorsal fin
    ctx.fillStyle = fish.color;
    ctx.beginPath();
    ctx.moveTo(-size * 0.08, -size * hgt * 0.58);
    ctx.lineTo(size * 0.1, -size * hgt * 1.02);
    ctx.lineTo(size * 0.24, -size * hgt * 0.5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (fish.id === "lantern") {           // glowing lure
      ctx.strokeStyle = "#caffbf"; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(size * 0.3, -size * 0.2);
      ctx.quadraticCurveTo(size * 0.55, -size * 0.5, size * 0.62, -size * 0.34);
      ctx.stroke();
      ctx.fillStyle = "#caffbf";
      ctx.beginPath(); ctx.arc(size * 0.62, -size * 0.32, 5, 0, Math.PI * 2); ctx.fill();
    }
    if (fish.shape === "beast") {          // glowing runes
      ctx.strokeStyle = "#c77dff"; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(-size * 0.18 + i * size * 0.2, 0, size * 0.07, 0.4, Math.PI * 1.5);
        ctx.stroke();
      }
    }
    if (fish.shape === "shark") {          // gill vents
      ctx.strokeStyle = "#495057"; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(size * 0.18 - i * 9, -size * 0.12);
        ctx.lineTo(size * 0.14 - i * 9, size * 0.12);
        ctx.stroke();
      }
    }
  }
  // eye
  const eyeX = fish.shape === "ray" ? size * 0.3 : size * 0.34;
  ctx.fillStyle = fish.id === "mechshark" || fish.id === "abyss" ? "#ff8500" : "#ffffff";
  ctx.beginPath(); ctx.arc(eyeX, -size * 0.07, Math.max(3, size * 0.055), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#020b14";
  ctx.beginPath(); ctx.arc(eyeX + 1, -size * 0.07, Math.max(1.6, size * 0.028), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---- scenery: dusk sky, drowned city, layered water ----
const skyline = [];
{
  let x = 250;
  while (x < PANEL_X) {
    const w = 42 + rand() * 66;
    skyline.push({ x, w, h: 60 + rand() * 150, lit: rand() });
    x += w + 6 + rand() * 18;
  }
}

function drawScenery() {
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  sky.addColorStop(0, "#3d348b");
  sky.addColorStop(0.45, "#ff8c42");
  sky.addColorStop(0.8, "#ffb35c");
  sky.addColorStop(1, "#ffd166");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PANEL_X, WATER_Y);

  // low sun with a halo
  const sun = ctx.createRadialGradient(760, 238, 8, 760, 238, 150);
  sun.addColorStop(0, "rgba(255,240,200,0.95)");
  sun.addColorStop(0.25, "rgba(255,209,102,0.75)");
  sun.addColorStop(1, "rgba(255,140,66,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(560, 60, 420, WATER_Y - 40);
  ctx.fillStyle = "#fff3d6";
  ctx.beginPath(); ctx.arc(760, 238, 34, 0, Math.PI * 2); ctx.fill();

  // rooftops still above the flood, a few windows lit
  for (const b of skyline) {
    ctx.fillStyle = "#3d348b";
    ctx.fillRect(b.x, WATER_Y - b.h, b.w, b.h);
    ctx.fillStyle = "rgba(255,209,102,0.85)";
    for (let wy = WATER_Y - b.h + 14; wy < WATER_Y - 16; wy += 24) {
      for (let wx = b.x + 8; wx < b.x + b.w - 10; wx += 18) {
        if (Math.sin(wx * 12.9898 + wy * 78.233) > 0.45) ctx.fillRect(wx, wy, 7, 10);
      }
    }
  }

  // layered water: shallow teal to near-black abyss
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, "#118ab2");
  water.addColorStop(0.35, "#073b4c");
  water.addColorStop(0.75, "#041e2e");
  water.addColorStop(1, "#020b14");
  ctx.fillStyle = water;
  ctx.fillRect(0, WATER_Y, PANEL_X, H - WATER_Y);

  // sunken street: building silhouettes, a lamp post, a bus stop sign
  ctx.fillStyle = "rgba(3,25,44,0.72)";
  for (const b of skyline) ctx.fillRect(b.x + 6, WATER_Y + 128 + (b.h % 60), b.w - 8, H);
  ctx.strokeStyle = "rgba(169,241,255,0.5)";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(612, H - 40); ctx.lineTo(612, WATER_Y + 150); ctx.stroke();
  ctx.fillStyle = "rgba(255,209,102,0.9)";
  ctx.beginPath(); ctx.arc(612, WATER_Y + 142, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(3,25,44,0.85)";
  ctx.fillRect(408, WATER_Y + 196, 8, 150);
  roundRect(384, WATER_Y + 158, 56, 40, 6); ctx.fill();
  text("BUS", 412, WATER_Y + 179, 17, "#a9f1ff", "center");

  // light rays slanting down from the surface
  ctx.fillStyle = "rgba(169,241,255,0.07)";
  for (let i = 0; i < 5; i++) {
    const rx = 380 + i * 130 + Math.sin(game.time * 0.4 + i) * 14;
    ctx.beginPath();
    ctx.moveTo(rx, WATER_Y);
    ctx.lineTo(rx + 46, WATER_Y);
    ctx.lineTo(rx + 150, H);
    ctx.lineTo(rx + 40, H);
    ctx.closePath(); ctx.fill();
  }

  // surface line, wavelets and sun glitter
  ctx.strokeStyle = "#a9f1ff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= PANEL_X; x += 14) {
    const y = WATER_Y + Math.sin(x * 0.045 + game.time * 2.4) * 3;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,209,102,0.65)";
  ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const gy = WATER_Y + 10 + i * 15;
    const gw = 26 + i * 9 + Math.sin(game.time * 3 + i * 2) * 10;
    ctx.beginPath(); ctx.moveTo(760 - gw / 2, gy); ctx.lineTo(760 + gw / 2, gy); ctx.stroke();
  }
  for (const r of ripples) {
    ctx.strokeStyle = `rgba(169,241,255,${r.a})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(r.x, WATER_Y + 4, r.r, r.r * 0.24, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = "rgba(202,240,248,0.75)";
  for (const b of bubbles) {
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- the angler on the dock, rod and line ----
function drawAnglerAndLine() {
  // dock planks and posts
  ctx.fillStyle = "#7f5539";
  ctx.fillRect(0, WATER_Y - 16, 300, 16);
  ctx.fillStyle = "#9c6644";
  for (let x = 4; x < 296; x += 42) ctx.fillRect(x, WATER_Y - 16, 36, 6);
  ctx.fillStyle = "#5e4028";
  ctx.fillRect(36, WATER_Y, 14, 120);
  ctx.fillRect(238, WATER_Y, 14, 150);

  const bob = Math.sin(game.time * 1.8) * 2;
  const ax = DOCK_X;
  const ay = WATER_Y - 16 + bob;
  // legs and boots
  ctx.fillStyle = "#343a40";
  ctx.fillRect(ax - 13, ay - 44, 11, 44);
  ctx.fillRect(ax + 4, ay - 44, 11, 44);
  ctx.fillStyle = "#212529";
  ctx.fillRect(ax - 16, ay - 7, 17, 7);
  ctx.fillRect(ax + 3, ay - 7, 17, 7);
  // yellow raincoat
  ctx.fillStyle = "#ffd60a";
  ctx.strokeStyle = "rgba(2,11,20,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ax - 22, ay - 38);
  ctx.quadraticCurveTo(ax - 24, ay - 96, ax - 6, ay - 108);
  ctx.lineTo(ax + 16, ay - 108);
  ctx.quadraticCurveTo(ax + 28, ay - 80, ax + 24, ay - 38);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // head, hood and red scarf
  ctx.fillStyle = "#f2c49b";
  ctx.beginPath(); ctx.arc(ax + 5, ay - 122, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffd60a";
  ctx.beginPath(); ctx.arc(ax + 2, ay - 126, 16, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ef476f";
  ctx.fillRect(ax - 8, ay - 112, 30, 9);
  const scarfWave = Math.sin(game.time * 3.4) * 5;
  ctx.beginPath();
  ctx.moveTo(ax - 8, ay - 108);
  ctx.quadraticCurveTo(ax - 34, ay - 100 + scarfWave, ax - 44, ay - 84 + scarfWave);
  ctx.lineTo(ax - 30, ay - 78 + scarfWave);
  ctx.quadraticCurveTo(ax - 20, ay - 92, ax - 4, ay - 100);
  ctx.closePath(); ctx.fill();
  // arm reaching to the rod grip
  ctx.strokeStyle = "#ffd60a";
  ctx.lineWidth = 11;
  ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(ax + 14, ay - 96); ctx.lineTo(ax + 42, ay - 78); ctx.stroke();

  // rod: bends harder as tension rises
  const bend = game.state === S.FIGHT ? game.tension * 0.55 : game.charging ? game.power * 26 : 8;
  const grip = { x: ax + 40, y: ay - 76 };
  const tip = { x: ROD_TIP.x, y: ROD_TIP.y + bend * 0.4 };
  ctx.strokeStyle = "#4a3220";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(grip.x - 22, grip.y + 14);
  ctx.quadraticCurveTo(lerp(grip.x, tip.x, 0.55), lerp(grip.y, tip.y, 0.55) - 16 + bend * 0.5, tip.x, tip.y);
  ctx.stroke();
  ctx.fillStyle = "#c0c7ce";
  ctx.beginPath(); ctx.arc(grip.x + 2, grip.y + 8, 7, 0, Math.PI * 2); ctx.fill();

  // the line itself: rod tip to hook / fish, sagging when slack
  const end = lineEnd();
  if (end) {
    const sag = game.state === S.FIGHT ? 4 : 46;
    ctx.strokeStyle = "rgba(248,249,250,0.92)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + end.x) / 2, (tip.y + end.y) / 2 + sag, end.x, end.y);
    ctx.stroke();
  }
  return tip;
}

function lineEnd() {
  if (game.state === S.CAST) return null;
  if (game.state === S.CATCH && game.caughtFish) {
    return { x: game.caughtFish.x - game.caughtFish.size * 0.4, y: game.caughtFish.y - 6 };
  }
  return { x: game.hook.x, y: game.hook.y };
}

function drawHookAndTarget() {
  if (game.state === S.FLY || game.state === S.WAIT || game.state === S.BITE) {
    const h = game.hook;
    ctx.strokeStyle = "#e9ecef";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(h.x, h.y + 8, 8, Math.PI * 0.15, Math.PI * 1.25);
    ctx.stroke();
    ctx.fillStyle = "#ef476f";
    ctx.beginPath(); ctx.arc(h.x, h.y - 4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(h.x, h.y - 6, 5, Math.PI, Math.PI * 2); ctx.fill();
  }
  if (game.state === S.BITE && game.targetFish) {
    const f = game.targetFish;
    drawFish(f, f.x, f.y, -1, 1, -0.25);
    text("!", f.x + 6, f.y - 52, 44, "#ffd166", "center", 900);
  }
  if (game.state === S.FIGHT && game.targetFish) {
    const f = game.targetFish;
    drawFish(f, f.x, f.y, -1, 1, -0.5 + Math.sin(game.time * 9 + f.phase) * 0.14);
  }
  if (game.state === S.CATCH && game.caughtFish) {
    const f = game.caughtFish;
    drawFish(f, f.x, f.y + Math.sin(game.time * 6) * 5, -1, 1.05, -0.35);
  }
}

// ---- HUD, catch-log panel and bars ----
function drawTopBar() {
  ctx.fillStyle = "rgba(3,32,54,0.88)";
  ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = "#48cae4";
  ctx.fillRect(0, 58, W, 3);
  text("ABYSS ANGLER", 22, 30, 30, "#ffd166", "left", 900);
  text("every cast salvages the sunken city", 268, 32, 15, "#bde0fe", "left", 600);
  const pop = 1 + game.coinPop * 0.35;
  text(`DAY ${game.day}`, 640, 30, 21, "#f8f9fa", "center");
  text(`CASTS ${game.castsLeft}/${CASTS_PER_DAY}`, 772, 30, 21, "#f8f9fa", "center");
  text(`🪙 ${game.coins}G`, 902, 30, Math.round(22 * pop), "#ffd166", "center", 900);
  text(`CAUGHT ${game.todayCatch.length}`, 1052, 30, 21, "#06d6a0", "center");
  text(`TODAY ${game.todayValue}G`, 1196, 30, 21, "#ffd166", "center");
}

function drawPanel() {
  ctx.fillStyle = "rgba(3,32,54,0.92)";
  ctx.fillRect(PANEL_X, 61, W - PANEL_X, H - 61);
  ctx.strokeStyle = "#48cae4";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(PANEL_X, 61); ctx.lineTo(PANEL_X, H); ctx.stroke();
  const px = PANEL_X + 20;
  text("CATCH LOG", px, 92, 25, "#ffd166", "left", 900);
  text(`Today: ${game.todayCatch.length} fish`, px, 124, 18, "#f8f9fa");
  text(`Today's value: ${game.todayValue}G`, px, 150, 18, "#ffd166");
  const unlocked = Object.keys(game.collection).length;
  text(`Collection ${unlocked}/${FISH_TYPES.length}`, px, 176, 18, "#bde0fe");
  ctx.fillStyle = "rgba(72,202,228,0.35)";
  ctx.fillRect(px, 194, W - PANEL_X - 40, 2);

  let y = 224;
  if (game.todayCatch.length === 0) {
    text("No catch yet today.", px, y, 16, "#bde0fe", "left", 600);
    text("The deep is waiting.", px, y + 26, 16, "#bde0fe", "left", 600);
    y += 64;
  }
  for (const f of game.todayCatch.slice(0, 6)) {
    drawFish(f, px + 26, y, 1, 0.52);
    text(f.name, px + 62, y - 11, 16, RARITY[f.rarity].color);
    text(`${f.weight.toFixed(2)} kg · ${f.value}G`, px + 62, y + 13, 15, "#f8f9fa", "left", 600);
    y += 52;
  }

  // gear levels + buttons (clickable, see input handler)
  const gy = Math.max(y + 8, 548);
  text("GEAR", px, gy, 18, "#ffd166", "left", 900);
  SHOP.forEach((item, i) => {
    const ly = gy + 26 + i * 24;
    const lv = game.upgrades[item.id];
    text(`${item.name} Lv.${lv}`, px, ly, 15, "#f8f9fa", "left", 600);
    for (let p = 0; p < item.maxLevel; p++) {
      ctx.fillStyle = p < lv ? "#06d6a0" : "rgba(189,224,254,0.3)";
      ctx.beginPath(); ctx.arc(px + 196 + p * 20, ly, 6, 0, Math.PI * 2); ctx.fill();
    }
  });
  drawButton(PANEL_X + 20, H - 52, 124, 38, "SHOP [B]", "shop");
  drawButton(PANEL_X + 156, H - 52, 124, 38, "BOOK [L]", "book");
}

const buttons = [];
function drawButton(x, y, w, h, label, action, enabled = true) {
  buttons.push({ x, y, w, h, action, enabled });
  ctx.fillStyle = enabled ? "#0b556e" : "rgba(73,80,87,0.55)";
  roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = enabled ? "#48cae4" : "#6c757d";
  ctx.lineWidth = 2; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 16, enabled ? "#f8f9fa" : "#adb5bd", "center", 800);
}

function drawBottomBar() {
  ctx.fillStyle = "rgba(3,32,54,0.88)";
  ctx.fillRect(0, H - 64, PANEL_X, 64);
  text(game.message, 24, H - 40, 19, "#f8f9fa");
  if (game.charging) {
    const bx = 24, bw = 420;
    ctx.fillStyle = "rgba(189,224,254,0.25)";
    roundRect(bx, H - 22, bw, 12, 6); ctx.fill();
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, "#06d6a0"); grad.addColorStop(0.65, "#ffd166"); grad.addColorStop(1, "#ef476f");
    ctx.fillStyle = grad;
    roundRect(bx, H - 22, bw * game.power, 12, 6); ctx.fill();
    text("POWER", bx + bw + 14, H - 15, 14, "#ffd166");
  }
  if (game.state === S.FIGHT) {
    const bx = 430, bw = 400, by = H - 26;
    const zones = [[0, 0.18, "#48cae4"], [0.18, 0.68, "#06d6a0"], [0.68, 0.86, "#ffd166"], [0.86, 1, "#ef476f"]];
    for (const [a, b, color] of zones) {
      ctx.fillStyle = color;
      ctx.fillRect(bx + bw * a, by, bw * (b - a), 16);
    }
    const px = bx + (bw * game.tension) / 100;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(px - 3, by - 7, 6, 30);
    ctx.strokeStyle = "#020b14"; ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, 16);
    text("TENSION", bx - 14, by + 8, 15, "#ffd166", "right", 800);
    text(`REEL ${Math.round(game.fightProgress * 100)}%`, bx + bw + 16, by + 8, 15, "#06d6a0", "left", 800);
  }
  if (game.state === S.WAIT) {
    text(`DEPTH ${Math.round(game.hook.depth / 10)}m`, PANEL_X - 24, H - 40, 16, "#a9f1ff", "right");
  }
}

// ---- popups: catch card, shop, book, day settlement ----
function popupFrame(x, y, w, h, title) {
  ctx.fillStyle = "rgba(3,32,54,0.94)";
  roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = "#48cae4"; ctx.lineWidth = 3; ctx.stroke();
  text(title, x + w / 2, y + 34, 27, "#ffd166", "center", 900);
}

function drawCatchCard() {
  const f = game.caughtFish;
  if (!f) return;
  const x = 520, y = 120, w = 400, h = 252;
  popupFrame(x, y, w, h, f.isNew ? "NEW COLLECTION ENTRY!" : "CAUGHT!");
  drawFish(f, x + w / 2, y + 108, 1, 1.15);
  text(f.name, x + w / 2, y + 162, 27, RARITY[f.rarity].color, "center", 900);
  text(`${RARITY[f.rarity].name} · ${f.weight.toFixed(2)} kg · ${f.value}G`,
    x + w / 2, y + 196, 20, "#f8f9fa", "center");
  text("Click / Space to cast again", x + w / 2, y + 230, 15, "#bde0fe", "center", 600);
}

function drawShop() {
  const x = 300, y = 108, w = 560, h = 452;
  popupFrame(x, y, w, h, "DOCK SHOP");
  text(`Coins: ${game.coins}G`, x + w / 2, y + 68, 19, "#ffd166", "center");
  SHOP.forEach((item, i) => {
    const ry = y + 104 + i * 78;
    const lv = game.upgrades[item.id];
    text(`${item.name}  Lv.${lv}/${item.maxLevel}`, x + 34, ry, 20, "#f8f9fa");
    text(item.desc, x + 34, ry + 27, 15, "#bde0fe", "left", 600);
    if (lv >= item.maxLevel) {
      drawButton(x + w - 164, ry - 16, 130, 42, "MAXED", "none", false);
    } else {
      const price = item.prices[lv];
      drawButton(x + w - 164, ry - 16, 130, 42, `BUY ${price}G`, `buy:${item.id}`, game.coins >= price);
    }
  });
  drawButton(x + w / 2 - 80, y + h - 58, 160, 42, "CLOSE [B]", "close");
}

function drawBook() {
  const x = 252, y = 96, w = 640, h = 480;
  popupFrame(x, y, w, h, "COLLECTION BOOK");
  FISH_TYPES.forEach((type, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = x + 36 + col * 312;
    const cy = y + 104 + row * 72;
    const known = game.collection[type.id];
    const ghost = { ...type, phase: i * 1.3 };
    if (known) {
      drawFish(ghost, cx + 44, cy, 1, 0.62);
      text(type.name, cx + 104, cy - 13, 17, RARITY[type.rarity].color);
      text(`x${known.count} · best ${known.maxWeight.toFixed(2)} kg`, cx + 104, cy + 13, 14, "#f8f9fa", "left", 600);
    } else {
      drawFish({ ...ghost, color: "#12303f", belly: "#12303f" }, cx + 44, cy, 1, 0.62);
      text("???", cx + 104, cy - 13, 17, "#6c8aa0");
      text(`${RARITY[type.rarity].name} · undiscovered`, cx + 104, cy + 13, 14, "#6c8aa0", "left", 600);
    }
  });
  drawButton(x + w / 2 - 80, y + h - 58, 160, 42, "CLOSE [L]", "close");
}

function drawDayEnd() {
  const s = daySummary();
  const x = 380, y = 118, w = 460, h = 420;
  popupFrame(x, y, w, h, `DAY ${game.day} SETTLED`);
  const rows = [
    ["Fish caught", `${s.count}`],
    ["Today's income", `${s.income}G`],
    ["Heaviest", s.heaviest ? `${s.heaviest.name} ${s.heaviest.weight.toFixed(2)} kg` : "—"],
    ["Rarest", s.rarest ? `${s.rarest.name} (${RARITY[s.rarest.rarity].name})` : "—"],
    ["Coins in purse", `${game.coins}G`],
    ["Collection", `${Object.keys(game.collection).length}/${FISH_TYPES.length}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 104 + i * 42;
    text(label, x + 44, ry, 18, "#bde0fe", "left", 600);
    text(value, x + w - 44, ry, 18, "#f8f9fa", "right");
  });
  drawButton(x + w / 2 - 110, y + h - 66, 220, 46, "NEXT DAY →", "nextDay");
}

function render() {
  buttons.length = 0;
  drawScenery();
  for (const a of ambient) {
    drawFish({ ...a.type, phase: a.phase }, a.x, a.y + Math.sin(game.time * 1.6 + a.phase) * 6, a.dir, a.scale, 0, 0.92);
  }
  drawAnglerAndLine();
  drawHookAndTarget();
  drawTopBar();
  drawPanel();
  drawBottomBar();
  if (game.state === S.CATCH) drawCatchCard();
  if (game.state === S.SHOP) drawShop();
  if (game.state === S.BOOK) drawBook();
  if (game.state === S.DAY_END) drawDayEnd();
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,240,200,${game.flash * 0.55})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---- update loop ----
function update(dt) {
  game.time += dt;
  game.flash = Math.max(0, game.flash - dt * 1.4);
  game.coinPop = Math.max(0, game.coinPop - dt * 2.2);
  for (const a of ambient) {
    a.x += a.dir * a.type.speed * 0.55 * dt;
    if (a.x > PANEL_X - 50) a.dir = -1;
    if (a.x < 310) a.dir = 1;
  }
  for (const b of bubbles) {
    b.y -= b.v * dt;
    if (b.y < WATER_Y + 6) { b.y = H - 30 - rand() * 60; b.x = 300 + rand() * 640; }
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    ripples[i].r += dt * 90 * ripples[i].strength;
    ripples[i].a -= dt * 0.9;
    if (ripples[i].a <= 0) ripples.splice(i, 1);
  }
  if (game.charging) game.power = clamp(game.power + dt * 0.85, 0, 1);
  if (game.state === S.FLY) updateFly(dt);
  else if (game.state === S.WAIT) updateWait(dt);
  else if (game.state === S.BITE) {
    game.biteTimer -= dt;
    if (game.biteTimer <= 0) escapeFish("Too slow — the fish spat the hook.");
  } else if (game.state === S.FIGHT) updateFight(dt);
}

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// ---- input: mouse and keyboard play the same verbs ----
function press() {
  input.held = true;
  if (game.state === S.CAST) startCharge();
  else if (game.state === S.BITE) strike();
  else if (game.state === S.CATCH || game.state === S.ESCAPE) nextCastOrDayEnd();
}
function release() {
  input.held = false;
  if (game.charging) releaseCast();
}
function toggleOverlay(which) {
  if (game.state === which) {
    setState(overlayReturn);
  } else if ([S.CAST, S.WAIT, S.CATCH, S.ESCAPE].includes(game.state)) {
    overlayReturn = game.state === S.CATCH || game.state === S.ESCAPE ? S.CAST : game.state;
    if (game.state === S.CATCH || game.state === S.ESCAPE) nextCastOrDayEnd();
    setState(which);
  }
}

canvas.addEventListener("mousedown", (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = ((e.clientX - rect.left) / rect.width) * W;
  const my = ((e.clientY - rect.top) / rect.height) * H;
  const hit = buttons.find((b) => b.enabled && mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  if (hit) {
    if (hit.action === "shop") toggleOverlay(S.SHOP);
    else if (hit.action === "book") toggleOverlay(S.BOOK);
    else if (hit.action === "close") setState(overlayReturn);
    else if (hit.action === "nextDay") nextDay();
    else if (hit.action.startsWith("buy:")) buyUpgrade(hit.action.slice(4));
    return;
  }
  if (game.state === S.SHOP || game.state === S.BOOK) return;
  press();
});
window.addEventListener("mouseup", release);
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  input.mouseX = ((e.clientX - rect.left) / rect.width) * W;
});
window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) e.preventDefault();
  if (e.repeat) return;
  input.keys.add(key);
  if (key === "b") toggleOverlay(S.SHOP);
  else if (key === "l") toggleOverlay(S.BOOK);
  else if (key === "escape" && (game.state === S.SHOP || game.state === S.BOOK)) setState(overlayReturn);
  else if (key === " " || key === "enter") {
    if (game.state === S.DAY_END) nextDay();
    else press();
  }
});
window.addEventListener("keyup", (e) => {
  const key = e.key.toLowerCase();
  input.keys.delete(key);
  if (key === " ") release();
});

// ---- screenshot scenes: ?shot=cover|fight|catch|shop plays a real
// mid-game moment forward with the same rules and data, frozen at a
// fixed clock so every render of the scene is identical. ----
function seedCatch(id, weight, value) {
  const type = FISH_TYPES.find((f) => f.id === id);
  const fish = { ...createFish(type), weight, value };
  game.todayCatch.unshift(fish);
  game.todayValue += value;
  game.coins += value;
  const known = game.collection[id];
  game.collection[id] = {
    count: (known?.count || 0) + 1,
    maxWeight: Math.max(known?.maxWeight || 0, weight),
  };
  return fish;
}

function applyShotScene(name) {
  game.time = 12.3;
  seedCatch("silver", 0.62, 16);
  seedCatch("coral", 1.24, 29);
  seedCatch("mackerel", 1.87, 44);
  game.castsLeft = 5;
  if (name === "cover") {
    game.hook.x = 700; game.hook.y = WATER_Y + 150; game.hook.depth = 104;
    setState(S.WAIT, "Waiting for a bite... A/D move the hook, W/S change depth.");
    splash(700, 1.2);
  } else if (name === "fight") {
    seedCatch("goldperch", 3.12, 98);
    game.castsLeft = 4;
    const fish = { ...createFish(FISH_TYPES.find((f) => f.id === "ruby")), weight: 5.4, value: 330 };
    fish.x = 640; fish.y = WATER_Y + 128;
    game.targetFish = fish;
    game.hook.x = fish.x - fish.size * 0.42;
    game.hook.y = fish.y - 4;
    game.tension = 62;
    game.fightProgress = 0.46;
    input.held = true;
    setState(S.FIGHT, "Hold to reel, release to give line. Watch the tension!");
  } else if (name === "catch") {
    const fish = seedCatch("lantern", 2.36, 184);
    fish.isNew = true;
    game.caughtFish = fish;
    fish.x = 430; fish.y = WATER_Y - 64;
    game.castsLeft = 4;
    splash(430, 2);
    setState(S.CATCH, "New collection entry! Caught a Neon Lanternfish! Click / Space to continue.");
  } else if (name === "shop") {
    seedCatch("goldperch", 2.74, 86);
    game.upgrades = { rod: 1, line: 2, bait: 1, lamp: 0 };
    game.hook.x = 660; game.hook.y = WATER_Y + 170; game.hook.depth = 124;
    overlayReturn = S.WAIT;
    setState(S.SHOP, "Spend the day's coins on better gear.");
  }
}

const shot = params.get("shot");
if (shot) {
  applyShotScene(shot);
  render();            // one frozen frame at a fixed clock
} else {
  requestAnimationFrame(frame);
}
