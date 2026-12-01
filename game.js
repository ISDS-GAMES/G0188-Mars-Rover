/**
 * MARS ROVER: SAMPLE HUNT
 * ==========================================================
 * Complete game engine — vanilla JS + HTML5 Canvas
 * No external libraries required. No external assets required.
 * ==========================================================
 */

// --- CanvasRenderingContext2D.roundRect polyfill (Safari < 15.4, older Edge) ---
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    this.beginPath();
    this.moveTo(x + r, y);
    this.arcTo(x + w, y,     x + w, y + h, r);
    this.arcTo(x + w, y + h, x,     y + h, r);
    this.arcTo(x,     y + h, x,     y,     r);
    this.arcTo(x,     y,     x + w, y,     r);
    this.closePath();
  };
}

(() => {
'use strict';

/* ============================================================
   CANVAS & CONTEXT
   ============================================================ */
const canvas = document.getElementById('game-canvas');
const ctx    = canvas.getContext('2d');

/* ============================================================
   DOM REFERENCES
   ============================================================ */
const HUD = {
  level    : document.getElementById('level'),
  timer    : document.getElementById('timer'),
  score    : document.getElementById('score'),
  samples  : document.getElementById('samples'),
  health   : document.getElementById('health'),
  objective: document.getElementById('objective-bar'),
};

const SCREENS = {
  menu        : document.getElementById('screen-menu'),
  instructions: document.getElementById('screen-instructions'),
  pause       : document.getElementById('screen-pause'),
  gameover    : document.getElementById('screen-gameover'),
  victory     : document.getElementById('screen-victory'),
};

const BTN = {
  start       : document.getElementById('btn-start'),
  instructions: document.getElementById('btn-instructions'),
  back        : document.getElementById('btn-back'),
  pauseHud    : document.getElementById('pause-btn'),
  mute        : document.getElementById('mute-btn'),
  resume      : document.getElementById('btn-resume'),
  restart     : document.getElementById('btn-restart'),
  mainmenuPause : document.getElementById('btn-mainmenu'),
  retry       : document.getElementById('btn-retry'),
  mainmenuLose  : document.getElementById('btn-mainmenu-lose'),
  next        : document.getElementById('btn-next'),
  mainmenuWin   : document.getElementById('btn-mainmenu-win'),
};

/* ============================================================
   CONSTANTS
   ============================================================ */
const WORLD_W  = 1200;   // logical world width  (canvas stretches to window)
const WORLD_H  = 700;    // logical world height
const ROVER_W  = 46;
const ROVER_H  = 28;
const SAMPLE_R = 14;     // sample glow radius
const COLLECT_DIST = 48; // px — how close rover must be to collect

const DAMAGE_PER_SEC   = 22;   // health per second lost when inside hazard
const OBSTACLE_DAMAGE  = 8;    // one-off health hit when bouncing off a rock

const HIGHSCORE_KEY = 'marsRoverHighScore';

/* ============================================================
   GAME STATE
   ============================================================ */
const G = {
  running          : false,
  paused           : false,
  level            : 1,
  score            : 0,
  timeLeft         : 0,
  health           : 100,
  samplesCollected : 0,
  totalSamples     : 0,
  rover            : null,
  obstacles        : [],   // static rocks / craters
  samples          : [],   // research samples
  hazards          : [],   // moving obstacles (level 2)
  particles        : [],   // visual sparks
  stars            : [],   // background stars (pre-generated)
  keys             : {},
  lastTime         : 0,
  muted            : false,
  hiScore          : 0,
  endReason        : '',   // 'time' | 'health'
};

/* ============================================================
   UTILITY
   ============================================================ */
const clamp  = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const dist2D = (a, b)      => Math.hypot(a.x - b.x, a.y - b.y);
const lerp   = (a, b, t)   => a + (b - a) * t;
const rand   = (lo, hi)    => lo + Math.random() * (hi - lo);

/* ============================================================
   COORDINATE SCALING
   (the logical world is WORLD_W × WORLD_H; the canvas is the
    actual window size; we scale everything proportionally)
   ============================================================ */
let scaleX = 1, scaleY = 1;
function logicalToCanvas(lx, ly) {
  return { x: lx * scaleX, y: ly * scaleY };
}
function updateScale() {
  scaleX = canvas.width  / WORLD_W;
  scaleY = canvas.height / WORLD_H;
}

/* ============================================================
   SCREEN MANAGEMENT
   ============================================================ */
function showScreen(name) {
  Object.values(SCREENS).forEach(s => s.classList.remove('active'));
  if (name && SCREENS[name]) SCREENS[name].classList.add('active');
}

/* ============================================================
   AUDIO  (synthesised with AudioContext — no audio files needed)
   ============================================================ */
let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function playTone(freq, type, vol, dur) {
  if (G.muted) return;
  try {
    const ac = getAudioCtx();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.4, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain); gain.connect(ac.destination);
    osc.start(); osc.stop(ac.currentTime + dur);
  } catch(_) {}
}
const SFX = {
  collect   : () => { playTone(880, 'sine', 0.3, 0.3); setTimeout(() => playTone(1320,'sine',0.2,0.2), 120); },
  hit       : () => { playTone(220, 'sawtooth', 0.3, 0.2); },
  gameOver  : () => { playTone(220,'square',0.3,0.1); setTimeout(()=>playTone(185,'square',0.3,0.1),110); setTimeout(()=>playTone(165,'square',0.3,0.4),220); },
  victory   : () => { [523,659,784,1047].forEach((f,i) => setTimeout(()=>playTone(f,'sine',0.3,0.3), i*140)); },
  levelUp   : () => { [659,784,1047,1319].forEach((f,i) => setTimeout(()=>playTone(f,'sine',0.3,0.25), i*110)); },
};

/* ============================================================
   PARTICLES
   ============================================================ */
function spawnParticles(x, y, color, count=12) {
  for (let i = 0; i < count; i++) {
    const angle = rand(0, Math.PI * 2);
    const speed = rand(0.5, 2.5);
    G.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1.0,
      decay: rand(0.02, 0.06),
      r: rand(2, 5),
      color,
    });
  }
}
function updateParticles(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i];
    p.x    += p.vx * dt * 60;
    p.y    += p.vy * dt * 60;
    p.life -= p.decay * dt * 60;
    if (p.life <= 0) G.particles.splice(i, 1);
  }
}
function drawParticles() {
  G.particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x * scaleX, p.y * scaleY, p.r * Math.min(scaleX, scaleY), 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  });
}

/* ============================================================
   STARS (background)
   ============================================================ */
function generateStars() {
  G.stars = [];
  for (let i = 0; i < 180; i++) {
    G.stars.push({
      x: rand(0, WORLD_W),
      y: rand(0, WORLD_H * 0.6), // stars in upper sky area
      r: rand(0.4, 1.8),
      alpha: rand(0.3, 1.0),
      twinkle: rand(0, Math.PI * 2),
    });
  }
}
let starTime = 0;
function drawBackground(dt) {
  starTime += dt;
  // Deep space gradient
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0,   '#06091a');
  bg.addColorStop(0.4, '#0d1225');
  bg.addColorStop(0.65,'#1a0d08');
  bg.addColorStop(1,   '#2a1208');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Stars
  G.stars.forEach(s => {
    const alpha = s.alpha * (0.6 + 0.4 * Math.sin(starTime * 1.5 + s.twinkle));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x * scaleX, s.y * scaleY, s.r * Math.min(scaleX, scaleY), 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  });

  // Martian terrain floor
  drawTerrain();
}

/* ============================================================
   TERRAIN (canvas-drawn Martian surface)
   ============================================================ */
let terrainPoints = null;
function buildTerrain() {
  // Procedural horizon ridge
  terrainPoints = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const baseY = 0.60 + 0.08 * Math.sin(t * Math.PI * 2.3)
                       + 0.04 * Math.sin(t * Math.PI * 5.1 + 1.2)
                       + 0.02 * Math.sin(t * Math.PI * 11 + 0.7);
    terrainPoints.push({ t, y: baseY });
  }
}
function drawTerrain() {
  if (!terrainPoints) return;
  const W = canvas.width, H = canvas.height;

  // Ground fill below horizon
  ctx.beginPath();
  ctx.moveTo(0, H);
  terrainPoints.forEach(p => ctx.lineTo(p.t * W, p.y * H));
  ctx.lineTo(W, H);
  ctx.closePath();

  const gnd = ctx.createLinearGradient(0, 0.58 * H, 0, H);
  gnd.addColorStop(0, '#5c2a1a');
  gnd.addColorStop(0.3, '#7a3418');
  gnd.addColorStop(1, '#3a1a08');
  ctx.fillStyle = gnd;
  ctx.fill();

  // Ridge highlight
  ctx.beginPath();
  terrainPoints.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.t * W, p.y * H);
    else ctx.lineTo(p.t * W, p.y * H);
  });
  ctx.strokeStyle = '#c06030';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Scatter small surface rocks (purely decorative)
  drawSurfaceDetail();
}
let surfaceRocks = null;
function buildSurfaceRocks() {
  surfaceRocks = [];
  for (let i = 0; i < 40; i++) {
    surfaceRocks.push({
      x: rand(0.02, 0.98),
      y: rand(0.65, 0.95),
      w: rand(0.004, 0.015),
      h: rand(0.003, 0.009),
      shade: `hsl(${rand(10,25)},${rand(40,60)}%,${rand(18,32)}%)`,
    });
  }
}
function drawSurfaceDetail() {
  if (!surfaceRocks) return;
  const W = canvas.width, H = canvas.height;
  surfaceRocks.forEach(r => {
    ctx.fillStyle = r.shade;
    ctx.beginPath();
    ctx.ellipse(r.x * W, r.y * H, r.w * W, r.h * H, 0, 0, Math.PI*2);
    ctx.fill();
  });
}

/* ============================================================
   COLLISION HELPERS
   ============================================================ */
function aabbOverlap(a, b) {
  // Both objects have .x .y (centre) .w .h (full size)
  return Math.abs(a.x - b.x) < (a.w + b.w) * 0.5 &&
         Math.abs(a.y - b.y) < (a.h + b.h) * 0.5;
}

/* ============================================================
   ROVER
   ============================================================ */
class Rover {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.w = ROVER_W; this.h = ROVER_H;
    this.angle = 0;         // radians
    this.speed = 0;
    this.maxSpeed = 3.2;    // logical px per frame at 60fps
    this.acc = 0.09;
    this.decc = 0.88;       // friction
    this.turnRate = 0.045;
    this.invincible = 0;    // ms of invincibility after hit
    this.wheelAnim = 0;     // wheel rotation angle
    this.exhaustTimer = 0;
  }

  update(dt) {
    const step = dt * 60;

    // Turn
    if (G.keys['ArrowLeft']  || G.keys['a']) this.angle -= this.turnRate * step;
    if (G.keys['ArrowRight'] || G.keys['d']) this.angle += this.turnRate * step;

    // Throttle
    const fwd = G.keys['ArrowUp']   || G.keys['w'];
    const rev = G.keys['ArrowDown'] || G.keys['s'];
    if (fwd)       this.speed = clamp(this.speed + this.acc * step, -this.maxSpeed, this.maxSpeed);
    else if (rev)  this.speed = clamp(this.speed - this.acc * step, -this.maxSpeed, this.maxSpeed);
    else           this.speed *= Math.pow(this.decc, step);

    if (Math.abs(this.speed) < 0.01) this.speed = 0;

    // Wheel animation
    this.wheelAnim += this.speed * 0.4 * step;

    // Exhaust particles when moving forward
    this.exhaustTimer -= dt * 1000;
    if (fwd && Math.abs(this.speed) > 0.5 && this.exhaustTimer <= 0) {
      this.exhaustTimer = 60;
      const ex = this.x - Math.cos(this.angle) * this.w * 0.5;
      const ey = this.y - Math.sin(this.angle) * this.h * 0.5;
      spawnParticles(ex, ey, 'rgba(180,100,50,0.7)', 2);
    }

    // Proposed new position
    const nx = this.x + Math.cos(this.angle) * this.speed * step;
    const ny = this.y + Math.sin(this.angle) * this.speed * step;

    // World boundary clamp
    const hw = this.w * 0.5, hh = this.h * 0.5;
    const bx = clamp(nx, hw, WORLD_W - hw);
    const by = clamp(ny, hh, WORLD_H - hh);
    if (bx !== nx || by !== ny) this.speed = 0;

    // Obstacle collision — test proposed position, then push rover OUT if stuck
    const testRect = { x: bx, y: by, w: this.w * 0.82, h: this.h * 0.82 };
    let hitOb = null;
    for (const ob of G.obstacles) {
      if (aabbOverlap(testRect, ob)) { hitOb = ob; break; }
    }

    if (!hitOb) {
      // No collision — accept move
      this.x = bx; this.y = by;
    } else {
      // Collision — keep old position, kill speed
      this.speed = 0;

      // --- SEPARATION: push rover out of obstacle along smallest overlap axis ---
      // This prevents "stuck inside rock" permanently
      const overlapX = (this.w * 0.82 + hitOb.w) * 0.5 - Math.abs(this.x - hitOb.x);
      const overlapY = (this.h * 0.82 + hitOb.h) * 0.5 - Math.abs(this.y - hitOb.y);
      if (overlapX > 0 && overlapY > 0) {
        if (overlapX < overlapY) {
          // Push horizontally
          this.x += overlapX * (this.x < hitOb.x ? -1 : 1);
        } else {
          // Push vertically
          this.y += overlapY * (this.y < hitOb.y ? -1 : 1);
        }
        // Re-clamp to world after push
        this.x = clamp(this.x, this.w * 0.5, WORLD_W - this.w * 0.5);
        this.y = clamp(this.y, this.h * 0.5, WORLD_H - this.h * 0.5);
      }

      // Damage on hit (once per invincibility window)
      if (this.invincible <= 0) {
        G.health = clamp(G.health - OBSTACLE_DAMAGE, 0, 100);
        this.invincible = 600;
        SFX.hit();
        spawnParticles(this.x, this.y, '#ff4400', 8);
      }
    }

    // Invincibility cooldown
    if (this.invincible > 0) this.invincible -= dt * 1000;
  }

  draw() {
    const cx = this.x * scaleX;
    const cy = this.y * scaleY;
    const sw = this.w * scaleX;
    const sh = this.h * scaleY;
    const ang = this.angle;
    const flash = this.invincible > 0 && Math.floor(this.invincible / 80) % 2 === 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    if (flash) ctx.globalAlpha = 0.4;

    // === Body ===
    ctx.fillStyle = '#607d8b';
    ctx.beginPath();
    ctx.roundRect(-sw*0.5, -sh*0.38, sw*0.95, sh*0.76, 4);
    ctx.fill();

    // === Solar panel (top) ===
    ctx.fillStyle = '#1a237e';
    ctx.fillRect(-sw*0.1, -sh*0.5, sw*0.45, sh*0.18);
    // panel grid lines
    ctx.strokeStyle = '#3949ab';
    ctx.lineWidth = 0.8;
    for (let i = 1; i < 4; i++) {
      const lx = -sw*0.1 + i * sw*0.45/4;
      ctx.beginPath(); ctx.moveTo(lx, -sh*0.5); ctx.lineTo(lx, -sh*0.32); ctx.stroke();
    }

    // === Camera mast ===
    ctx.fillStyle = '#546e7a';
    ctx.fillRect(sw*0.3, -sh*0.55, sw*0.08, sh*0.4);
    ctx.fillStyle = '#cfd8dc';
    ctx.beginPath();
    ctx.arc(sw*0.34, -sh*0.57, sw*0.07, 0, Math.PI*2);
    ctx.fill();

    // === Wheels (6 wheels) ===
    const wheelPositions = [-sw*0.38, -sw*0.03, sw*0.3];
    const wheelY = sh*0.36;
    const wr = sh*0.22, wt = sh*0.1;

    wheelPositions.forEach(wx => {
      [-1, 1].forEach(side => {
        const wy = side * wheelY;
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(this.wheelAnim);
        // Tyre
        ctx.fillStyle = '#263238';
        ctx.beginPath();
        ctx.arc(0, 0, wr, 0, Math.PI*2);
        ctx.fill();
        // Tread
        ctx.strokeStyle = '#37474f';
        ctx.lineWidth = wr * 0.35;
        ctx.beginPath();
        ctx.arc(0, 0, wr * 0.68, 0, Math.PI*2);
        ctx.stroke();
        // Hub
        ctx.fillStyle = '#90a4ae';
        ctx.beginPath();
        ctx.arc(0, 0, wr * 0.28, 0, Math.PI*2);
        ctx.fill();
        ctx.restore();
      });
    });

    // === Chassis bar connecting wheels ===
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = sh*0.08;
    wheelPositions.forEach(wx => {
      ctx.beginPath();
      ctx.moveTo(wx, -wheelY);
      ctx.lineTo(wx,  wheelY);
      ctx.stroke();
    });

    // === Antenna ===
    ctx.strokeStyle = '#eceff1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-sw*0.4, -sh*0.38);
    ctx.lineTo(-sw*0.52, -sh*0.72);
    ctx.stroke();
    ctx.fillStyle = '#ff5252';
    ctx.beginPath();
    ctx.arc(-sw*0.52, -sh*0.72, 2.5, 0, Math.PI*2);
    ctx.fill();

    ctx.restore();
  }
}

/* ============================================================
   OBSTACLE (rock / crater)
   ============================================================ */
class Obstacle {
  constructor(x, y, w, h, type='rock') {
    this.x = x; this.y = y;
    this.w = w; this.h = h;
    this.type = type;
    this.seed = Math.random() * 1000;
  }
  draw() {
    const cx = this.x * scaleX, cy = this.y * scaleY;
    const sw = this.w * scaleX, sh = this.h * scaleY;
    ctx.save();
    ctx.translate(cx, cy);

    if (this.type === 'crater') {
      // Crater ring
      const r = Math.max(sw, sh) * 0.5;
      const grad = ctx.createRadialGradient(0, 0, r*0.2, 0, 0, r);
      grad.addColorStop(0, 'rgba(10,5,0,0.9)');
      grad.addColorStop(0.6, 'rgba(80,30,10,0.5)');
      grad.addColorStop(1, 'rgba(120,55,20,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, sw*0.5, sh*0.5, 0, 0, Math.PI*2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,100,50,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, sw*0.5, sh*0.5, 0, 0, Math.PI*2);
      ctx.stroke();
    } else {
      // Rock — irregular polygon
      const r = Math.min(sw, sh) * 0.5;
      ctx.fillStyle = this._rockColor();
      ctx.beginPath();
      const sides = 7;
      for (let i = 0; i < sides; i++) {
        const ang = (i / sides) * Math.PI * 2;
        const rr = r * (0.75 + 0.25 * Math.sin(ang * 2.3 + this.seed));
        const px = Math.cos(ang) * rr * (sw / Math.min(sw,sh));
        const py = Math.sin(ang) * rr * (sh / Math.min(sw,sh));
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      // Highlight
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.ellipse(-r*0.15, -r*0.2, r*0.3, r*0.18, -0.5, 0, Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  _rockColor() {
    const h = 15 + (this.seed % 10);
    const s = 35 + (this.seed % 20);
    const l = 22 + (this.seed % 18);
    return `hsl(${h},${s}%,${l}%)`;
  }
}

/* ============================================================
   RESEARCH SAMPLE
   ============================================================ */
class Sample {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.r = SAMPLE_R;
    this.collected = false;
    this.pulse = Math.random() * Math.PI * 2;
  }
  update(dt) {
    this.pulse += dt * 3.5;
  }
  draw(dt) {
    if (this.collected) return;
    const cx = this.x * scaleX, cy = this.y * scaleY;
    const r  = this.r * Math.min(scaleX, scaleY);
    const pf = 0.75 + 0.25 * Math.sin(this.pulse);  // pulse factor

    ctx.save();
    ctx.translate(cx, cy);

    // Outer glow
    const grd = ctx.createRadialGradient(0, 0, r*0.2, 0, 0, r * 2.8 * pf);
    grd.addColorStop(0,   'rgba(0,255,140,0.55)');
    grd.addColorStop(0.4, 'rgba(0,220,100,0.2)');
    grd.addColorStop(1,   'rgba(0,200,80,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.8 * pf, 0, Math.PI*2);
    ctx.fill();

    // Core orb
    const core = ctx.createRadialGradient(-r*0.3, -r*0.3, r*0.05, 0, 0, r);
    core.addColorStop(0, '#a0ffcc');
    core.addColorStop(0.5,'#00e676');
    core.addColorStop(1, '#00a152');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI*2);
    ctx.fill();

    // Shine
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(-r*0.28, -r*0.3, r*0.3, 0, Math.PI*2);
    ctx.fill();

    // Label
    ctx.fillStyle = 'rgba(0,80,30,0.9)';
    ctx.font = `bold ${Math.max(8, r * 0.9)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚗', 0, 0);

    ctx.restore();
  }
}

/* ============================================================
   MOVING HAZARD (level 2)
   ============================================================ */
class MovingHazard extends Obstacle {
  constructor(x, y, w, h, vx, vy) {
    super(x, y, w, h, 'rock');
    this.vx = vx;   // logical px/second
    this.vy = vy;
  }
  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const hw = this.w * 0.5, hh = this.h * 0.5;
    if (this.x - hw < 0 || this.x + hw > WORLD_W) this.vx *= -1;
    if (this.y - hh < 0 || this.y + hh > WORLD_H) this.vy *= -1;
    this.x = clamp(this.x, hw, WORLD_W - hw);
    this.y = clamp(this.y, hh, WORLD_H - hh);
  }
  draw() {
    // Red tint for moving hazards
    ctx.save();
    ctx.shadowColor = 'rgba(255,60,0,0.6)';
    ctx.shadowBlur = 10;
    super.draw();
    ctx.restore();
  }
}

/* ============================================================
   LEVEL DEFINITIONS
   ============================================================ */
const LEVEL_DATA = {
  1: {
    time: 120,
    objectives: ['Collect Sample Alpha', 'Collect Sample Beta'],
    obstacles: [
      { x:380, y:280, w:55, h:55, type:'rock'   },
      { x:220, y:150, w:40, h:40, type:'rock'   },
      { x:520, y:430, w:65, h:65, type:'rock'   },
      { x:160, y:400, w:50, h:50, type:'rock'   },
      { x:680, y:170, w:38, h:38, type:'rock'   },
      { x:900, y:300, w:48, h:48, type:'rock'   },
      { x:470, y:480, w:70, h:40, type:'crater' },
      { x:800, y:430, w:60, h:60, type:'crater' },
      { x:140, y:240, w:55, h:35, type:'crater' },
      { x:1050, y:200, w:45, h:45, type:'rock'  },
    ],
    samples: [
      { x:110, y:120 },
      { x:1080, y:530 },
    ],
    hazards: [],
  },
  2: {
    time: 150,
    objectives: ['Secure Sample Gamma', 'Secure Sample Delta'],
    obstacles: [
      { x:300, y:220, w:50, h:50, type:'rock'   },
      { x:500, y:270, w:50, h:50, type:'rock'   },
      { x:220, y:370, w:55, h:55, type:'rock'   },
      { x:640, y:200, w:45, h:45, type:'rock'   },
      { x:750, y:340, w:35, h:35, type:'rock'   },
      { x:950, y:260, w:50, h:50, type:'rock'   },
      { x:400, y:500, w:70, h:40, type:'crater' },
      { x:820, y:470, w:65, h:65, type:'crater' },
      { x:1100, y:350, w:55, h:35, type:'crater'},
      { x:160, y:530, w:48, h:48, type:'rock'   },
      { x:1050, y:140, w:40, h:40, type:'rock'  },
      { x:600, y:460, w:42, h:42, type:'rock'   },
    ],
    samples: [
      { x:130, y:540 },
      { x:1070, y:100 },
    ],
    hazards: [
      { x:420, y:160, w:38, h:38, vx:65,  vy:40  },
      { x:650, y:430, w:44, h:44, vx:-80, vy:-50 },
      { x:900, y:200, w:36, h:36, vx:55,  vy:-70 },
    ],
  },
};

/* ============================================================
   GAME LOOP
   ============================================================ */
function gameLoop(timestamp) {
  if (!G.running) return;
  const dt = Math.min((timestamp - G.lastTime) / 1000, 0.05); // seconds, capped at 50ms
  G.lastTime = timestamp;

  if (!G.paused) {
    update(dt);
  }
  render(dt);
  requestAnimationFrame(gameLoop);
}

/* ============================================================
   UPDATE
   ============================================================ */
function update(dt) {
  // --- Timer
  G.timeLeft -= dt;
  if (G.timeLeft <= 0) {
    G.timeLeft = 0;
    G.endReason = 'time';
    endGame(false);
    return;
  }

  // --- Rover
  G.rover.update(dt);

  // --- Moving hazards
  G.hazards.forEach(h => h.update(dt));

  // --- Hazard damage (rover inside moving hazard)
  let inHazard = false;
  for (const h of G.hazards) {
    if (aabbOverlap(G.rover, h)) {
      inHazard = true;
      G.health = clamp(G.health - DAMAGE_PER_SEC * dt, 0, 100);
      break;
    }
  }
  if (inHazard) {
    if (G.rover.invincible <= 0) {
      G.rover.invincible = 350;
      SFX.hit();
      spawnParticles(G.rover.x, G.rover.y, '#ff3d00', 6);
    }
    if (G.health <= 0) {
      G.endReason = 'health';
      endGame(false);
      return;
    }
  }

  // --- Health zero check
  if (G.health <= 0) { G.endReason = 'health'; endGame(false); return; }

  // --- Particles
  updateParticles(dt);

  // --- Sample collection (Space key)
  if (G.keys[' ']) {
    G.keys[' '] = false; // consume
    G.samples.forEach(s => {
      if (!s.collected && dist2D(G.rover, s) < COLLECT_DIST) {
        s.collected = true;
        G.samplesCollected++;
        G.score += 150 + Math.floor(G.timeLeft * 0.5);
        SFX.collect();
        spawnParticles(s.x, s.y, '#00ff80', 20);
        spawnParticles(s.x, s.y, '#ffffff', 10);
      }
    });
  }

  // --- Sample pulse update
  G.samples.forEach(s => s.update(dt));

  // --- Win condition
  if (G.samplesCollected >= G.totalSamples) {
    G.score += Math.floor(G.timeLeft * 2); // time bonus
    endGame(true);
    return;
  }

  // --- Update HUD
  updateHUD();
}

function updateHUD() {
  HUD.level.textContent   = `LVL ${G.level}`;
  HUD.timer.textContent   = `⏱ ${Math.max(0, Math.ceil(G.timeLeft))}`;
  HUD.score.textContent   = `⭐ ${Math.floor(G.score)}`;
  HUD.samples.textContent = `🧪 ${G.samplesCollected} / ${G.totalSamples}`;

  const hp = Math.ceil(G.health);
  const hpIcon = hp > 60 ? '❤️' : hp > 30 ? '🧡' : '💔';
  HUD.health.textContent  = `${hpIcon} ${hp}`;
  HUD.health.style.color  = hp > 60 ? '#ff6b6b' : hp > 30 ? '#ffa500' : '#ff2222';

  // Objective bar
  const ldata = LEVEL_DATA[G.level];
  const objs = ldata.objectives.map((o, i) => {
    const done = G.samples[i] && G.samples[i].collected;
    return `<span style="color:${done?'#69f0ae':'#ffcc88'}">${done?'✅':'⬜'} ${o}</span>`;
  });
  HUD.objective.innerHTML = objs.join('  &nbsp;|&nbsp;  ');
}

/* ============================================================
   RENDER
   ============================================================ */
let lastDt = 0;
function render(dt) {
  lastDt = dt;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawBackground(dt);

  // Static obstacles
  G.obstacles.forEach(o => o.draw());

  // Moving hazards
  G.hazards.forEach(h => h.draw());

  // Sample proximity indicator
  G.samples.forEach(s => {
    if (!s.collected && dist2D(G.rover, s) < COLLECT_DIST * 1.4) {
      drawCollectPrompt(s);
    }
  });

  // Samples
  G.samples.forEach(s => s.draw(dt));

  // Particles (behind rover)
  drawParticles();

  // Rover
  G.rover.draw();

  // Minimap
  drawMinimap();

  // Health bar on canvas (bottom-left)
  drawHealthBar();
}

function drawCollectPrompt(s) {
  const cx = s.x * scaleX, cy = (s.y - SAMPLE_R * 2.5) * scaleY;
  const fScale = Math.max(0.7, Math.min(scaleX, scaleY));
  ctx.save();
  ctx.font = `bold ${12 * fScale}px 'Segoe UI', sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 4;
  ctx.fillText('[Space] Collect', cx, cy);
  ctx.restore();
}

function drawHealthBar() {
  const barW = Math.max(100, 160 * scaleX);
  const barH = Math.max(8, 10 * scaleY);
  const bx = 14 * Math.max(0.7, scaleX);
  const by = canvas.height - Math.max(22, 28 * scaleY);
  const fScale = Math.max(0.7, Math.min(scaleX, scaleY));

  ctx.save();
  // Background
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 3); ctx.fill();
  // Fill
  const pct = G.health / 100;
  const hpColor = pct > 0.6 ? '#4caf50' : pct > 0.3 ? '#ff9800' : '#f44336';
  ctx.fillStyle = hpColor;
  ctx.beginPath(); ctx.roundRect(bx, by, barW * pct, barH, 2); ctx.fill();
  // Label
  ctx.fillStyle = '#fff';
  ctx.font = `${10 * fScale}px 'Segoe UI'`;
  ctx.textAlign = 'left';
  ctx.fillText('HULL INTEGRITY', bx, by - 4 * fScale);
  ctx.restore();
}

function drawMinimap() {
  const mw = Math.max(84, 110 * scaleX);
  const mh = Math.max(50, 65  * scaleY);
  const mx = canvas.width  - mw - 14 * Math.max(0.7, scaleX);
  const my = canvas.height - mh - 14 * Math.max(0.7, scaleY);

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 5); ctx.fill(); ctx.stroke();

  const sx = mw / WORLD_W;
  const sy = mh / WORLD_H;

  // Obstacles
  G.obstacles.forEach(o => {
    ctx.fillStyle = 'rgba(140,70,30,0.8)';
    ctx.fillRect(mx + o.x * sx - 2, my + o.y * sy - 2, 4, 4);
  });

  // Hazards
  G.hazards.forEach(h => {
    ctx.fillStyle = 'rgba(255,80,0,0.9)';
    ctx.fillRect(mx + h.x * sx - 2, my + h.y * sy - 2, 4, 4);
  });

  // Samples
  G.samples.forEach(s => {
    if (s.collected) return;
    ctx.fillStyle = '#00ff80';
    ctx.beginPath();
    ctx.arc(mx + s.x * sx, my + s.y * sy, 3, 0, Math.PI*2);
    ctx.fill();
  });

  // Rover
  ctx.fillStyle = '#90caf9';
  ctx.beginPath();
  ctx.arc(mx + G.rover.x * sx, my + G.rover.y * sy, 3.5, 0, Math.PI*2);
  ctx.fill();

  // Label
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.font = `${8 * Math.min(scaleX,scaleY)}px monospace`;
  ctx.textAlign = 'left';
  ctx.fillText('MAP', mx + 4, my + 10 * scaleY);

  ctx.restore();
}

/* ============================================================
   LEVEL LOADER
   ============================================================ */
async function loadLevel(num) {
  const cfg = LEVEL_DATA[num];
  if (!cfg) return;

  G.level            = num;
  G.timeLeft         = cfg.time;
  G.health           = 100;
  G.score            = 0;
  G.samplesCollected = 0;
  G.totalSamples     = cfg.samples.length;
  G.particles        = [];
  G.keys             = {};
  G.endReason        = '';

  // Rover starts centre
  G.rover = new Rover(WORLD_W / 2, WORLD_H / 2);

  // Obstacles
  G.obstacles = cfg.obstacles.map(o => new Obstacle(o.x, o.y, o.w, o.h, o.type));

  // Samples
  G.samples = cfg.samples.map(s => new Sample(s.x, s.y));

  // Hazards
  G.hazards = (cfg.hazards || []).map(h =>
    new MovingHazard(h.x, h.y, h.w, h.h, h.vx, h.vy)
  );

  updateHUD();
}

/* ============================================================
   GAME FLOW
   ============================================================ */
function startGameLoop() {
  G.running = true;
  G.paused  = false;
  G.lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

function pauseGame() {
  G.paused = true;
  showScreen('pause');
}

function resumeGame() {
  G.paused  = false;
  G.lastTime = performance.now();
  showScreen(null); // hide all
}

function endGame(victory) {
  G.running = false;
  if (victory) {
    // High score
    const prevHi = G.hiScore;
    G.hiScore = Math.max(G.hiScore, Math.floor(G.score));
    try { localStorage.setItem(HIGHSCORE_KEY, G.hiScore); } catch(_) {}

    document.getElementById('final-score-win').textContent =
      `Score: ${Math.floor(G.score)}  |  Level ${G.level} Complete`;
    document.getElementById('victory-title').textContent =
      G.level >= 2 ? '🏆 All Missions Complete!' : '✅ Level Complete!';

    const newRec = document.getElementById('new-record');
    if (G.score > prevHi) newRec.classList.remove('hidden');
    else newRec.classList.add('hidden');

    // If last level, rename "Next" button
    BTN.next.textContent = G.level >= 2 ? '↺ Play Again' : '▶ Next Level';

    showScreen('victory');
    if (G.level >= 2) SFX.victory();
    else SFX.levelUp();
  } else {
    const reason = G.endReason === 'time' ? 'Timer expired.' : 'Rover hull destroyed.';
    document.getElementById('gameover-reason').textContent = reason;
    document.getElementById('final-score-lose').textContent = `Score: ${Math.floor(G.score)}`;
    showScreen('gameover');
    SFX.gameOver();
  }

  updateHiScoreDisplay();
}

function updateHiScoreDisplay() {
  const el = document.getElementById('hi-score-display');
  if (el) el.textContent = `Best Score: ${G.hiScore}`;
}

/* ============================================================
   INPUT
   ============================================================ */
function setupInput() {
  const normKey = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (G.running && !G.paused) pauseGame();
      else if (G.paused) resumeGame();
      return;
    }
    const key = normKey(e);
    G.keys[key] = true;
    if (e.code === 'Space' || e.key === ' ') {
      G.keys[' '] = true;
      e.preventDefault(); // stop page scroll
    }
  });
  window.addEventListener('keyup', e => {
    G.keys[normKey(e)] = false;
    if (e.code === 'Space') G.keys[' '] = false;
  });
  // Lose focus → release all keys to prevent stuck movement
  window.addEventListener('blur', () => { G.keys = {}; });
}

/* ============================================================
   RESIZE
   ============================================================ */
function resize() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  updateScale();
}

/* ============================================================
   BUTTON BINDINGS
   ============================================================ */
function bindButtons() {
  BTN.start.onclick = async () => {
    await loadLevel(1);
    showScreen(null);
    startGameLoop();
  };

  BTN.instructions.onclick = () => showScreen('instructions');
  BTN.back.onclick         = () => showScreen('menu');

  BTN.pauseHud.onclick = () => {
    if (!G.running) return;
    if (G.paused) resumeGame();
    else pauseGame();
  };

  BTN.mute.onclick = () => {
    G.muted = !G.muted;
    BTN.mute.textContent = G.muted ? '🔇' : '🔊';
  };

  BTN.resume.onclick  = resumeGame;
  BTN.restart.onclick = async () => {
    showScreen(null);
    await loadLevel(G.level);
    startGameLoop();
  };
  BTN.mainmenuPause.onclick = () => {
    G.running = false; G.paused = false;
    showScreen('menu');
  };

  BTN.retry.onclick = async () => {
    showScreen(null);
    await loadLevel(G.level);
    startGameLoop();
  };
  BTN.mainmenuLose.onclick = () => {
    G.running = false;
    showScreen('menu');
  };

  BTN.next.onclick = async () => {
    showScreen(null);
    if (G.level < 2) {
      await loadLevel(G.level + 1);
    } else {
      await loadLevel(1); // loop back
    }
    startGameLoop();
  };
  BTN.mainmenuWin.onclick = () => {
    G.running = false;
    showScreen('menu');
  };
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  // Load high score
  try { G.hiScore = parseInt(localStorage.getItem(HIGHSCORE_KEY) || '0', 10) || 0; } catch(_) {}
  updateHiScoreDisplay();

  // Initial canvas size
  resize();
  window.addEventListener('resize', resize);

  // Pre-generate static assets
  generateStars();
  buildTerrain();
  buildSurfaceRocks();

  // Input & buttons
  setupInput();
  bindButtons();

  // Show main menu
  showScreen('menu');
}

init();

})(); // end IIFE
