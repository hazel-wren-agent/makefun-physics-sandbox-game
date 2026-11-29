// world.js — the sandbox's state: the pieces, the stage's static frame, the scene
// builders (castle, pyramid), the bomb, and the fixed-step advance. No drawing here.

import { Body, SHAPE_CIRCLE, SHAPE_POLY, stepWorld } from './physics.js';
import { STAGE, STEP, SUBSTEPS, ITERATIONS, GRAVITY, MAX_BODIES } from './config.js';
import { pick } from './random.js';

export const CRATE = 46;

function boxVerts(w, h) {
  const x = w / 2, y = h / 2;
  return [{ x: -x, y: -y }, { x: x, y: -y }, { x: x, y: y }, { x: -x, y: y }];
}

function regularVerts(n, r, startAngle = -Math.PI / 2) {
  const verts = [];
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i / n) * Math.PI * 2;
    verts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return verts;
}

function triVerts(size) {
  return [{ x: 0, y: -size * 0.62 }, { x: size * 0.58, y: size * 0.42 }, { x: -size * 0.58, y: size * 0.42 }];
}

/** The world: dynamic pieces plus the static floor and walls that frame the stage. */
export class World {
  constructor(rng) {
    this.rng = rng;
    this.bodies = [];
    this.particles = [];
    this.gravityMode = 1; // 1 down, 0 off, -1 up
    this.shake = 0;
    this.time = 0;
    const floor = new Body({
      x: STAGE.width / 2, y: STAGE.groundTop + 40, shape: SHAPE_POLY,
      verts: boxVerts(STAGE.width + 400, 80), kind: 'floor', isStatic: true, friction: 0.9,
    });
    const left = new Body({
      x: -30, y: STAGE.height / 2, shape: SHAPE_POLY,
      verts: boxVerts(60, STAGE.height * 2), kind: 'wall', isStatic: true, friction: 0.2,
    });
    const right = new Body({
      x: STAGE.width + 30, y: STAGE.height / 2, shape: SHAPE_POLY,
      verts: boxVerts(60, STAGE.height * 2), kind: 'wall', isStatic: true, friction: 0.2,
    });
    this.statics = [floor, left, right];
  }

  get pieces() {
    return this.bodies.length;
  }

  add(body) {
    this.bodies.push(body);
    if (this.bodies.length > MAX_BODIES) {
      const idx = this.bodies.findIndex((b) => b.sleeping);
      this.bodies.splice(idx === -1 ? 0 : idx, 1);
    }
    return body;
  }

  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i !== -1) this.bodies.splice(i, 1);
  }

  clear() {
    this.bodies = [];
    this.particles = [];
  }

  /** Spawn one piece of `kind` centred at (x, y). Kinds: box, ball, tri, penta, plank, heavy. */
  spawn(kind, x, y, opts = {}) {
    let body;
    const jitter = () => (this.rng() - 0.5) * 6;
    if (kind === 'ball') {
      body = new Body({ x, y, shape: SHAPE_CIRCLE, radius: opts.radius ?? 21, kind, density: 0.9, restitution: 0.32, friction: 0.45 });
    } else if (kind === 'heavy') {
      body = new Body({ x, y, shape: SHAPE_CIRCLE, radius: opts.radius ?? 30, kind, density: 3.2, restitution: 0.05, friction: 0.6 });
    } else if (kind === 'tri') {
      body = new Body({ x, y, shape: SHAPE_POLY, verts: triVerts(52), kind, density: 1, restitution: 0.08 });
    } else if (kind === 'penta') {
      body = new Body({ x, y, shape: SHAPE_POLY, verts: regularVerts(5, 30), kind, density: 1, restitution: 0.08 });
    } else if (kind === 'plank') {
      body = new Body({ x, y, shape: SHAPE_POLY, verts: boxVerts(opts.length ?? 150, 17), kind, density: 0.85, friction: 0.7, restitution: 0.05, angle: opts.angle ?? 0 });
    } else {
      body = new Body({ x, y, shape: SHAPE_POLY, verts: boxVerts(CRATE, CRATE), kind: 'box', density: 1, friction: 0.62, restitution: 0.06 });
    }
    if (opts.vx) body.vx = opts.vx;
    if (opts.vy) body.vy = opts.vy;
    if (opts.va) body.va = opts.va;
    return this.add(body);
  }

  /** The topmost dynamic piece under a point, or null. */
  pieceAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (x < b.aabb.minX || x > b.aabb.maxX || y < b.aabb.minY || y > b.aabb.maxY) continue;
      if (b.shape === SHAPE_CIRCLE) {
        if ((x - b.x) ** 2 + (y - b.y) ** 2 <= b.radius * b.radius) return b;
      } else if (pointInConvex(b, x, y)) return b;
    }
    return null;
  }

  /** Detonate at (x, y): a radial shove, a spin, dust and a screen shake. */
  explode(x, y, radius = 200, power = 1150) {
    for (const b of this.bodies) {
      const dx = b.x - x, dy = b.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > radius + 40) continue;
      const fall = Math.max(0, 1 - d / (radius + 40));
      const s = fall * power * Math.min(1.15, Math.max(0.35, b.invMass));
      b.wake();
      b.vx += (dx / d) * s;
      b.vy += (dy / d) * s - fall * 190;
      b.va += (this.rng() - 0.5) * 9 * fall;
    }
    for (let i = 0; i < 26; i++) {
      const a = this.rng() * Math.PI * 2;
      const sp = 60 + this.rng() * 320;
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.7 + this.rng() * 0.7, age: 0,
        size: 3 + this.rng() * 7, color: pick(this.rng, ['#ffd94d', '#ff8a5a', '#c9cede', '#ffffff']),
      });
    }
    this.shake = Math.min(14, this.shake + 9);
  }

  /** Advance one fixed STEP (split into substeps), then age the particles. */
  step() {
    const dt = STEP / SUBSTEPS;
    const g = GRAVITY * this.gravityMode;
    const all = this.statics.concat(this.bodies);
    for (let s = 0; s < SUBSTEPS; s++) stepWorld(all, dt, g, ITERATIONS);
    this.time += STEP;
    for (const p of this.particles) {
      p.age += STEP;
      p.x += p.vx * STEP; p.y += p.vy * STEP;
      p.vy += 500 * STEP; p.vx *= 0.98;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 40 * STEP);
  }
}

function pointInConvex(body, x, y) {
  const vs = body.worldVerts;
  let sign = 0;
  for (let i = 0; i < vs.length; i++) {
    const p = vs[i], q = vs[(i + 1) % vs.length];
    const c = (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    if (c !== 0) {
      const s = Math.sign(c);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

/** A castle: two four-crate towers, a long bridge plank, a keep and a triangle roof. */
export function buildCastle(world, cx = 420) {
  const floorY = STAGE.groundTop;
  const half = CRATE / 2;
  for (const dx of [-110, 110]) {
    for (let lvl = 0; lvl < 4; lvl++) {
      world.spawn('box', cx + dx, floorY - half - lvl * CRATE);
    }
  }
  const towerTop = floorY - CRATE * 4; // y of the towers' top faces
  world.spawn('plank', cx, towerTop - 8.5, { length: 280 });
  const bridgeTop = towerTop - 17;
  world.spawn('ball', cx - 96, bridgeTop - 21);
  world.spawn('ball', cx + 96, bridgeTop - 21);
  world.spawn('box', cx, bridgeTop - half);
  // A short plank caps the keep so the roof's wide base has a full seat.
  world.spawn('plank', cx, bridgeTop - CRATE - 8.5, { length: 100 });
  world.spawn('tri', cx, bridgeTop - CRATE - 17 - 22);
  world.spawn('penta', cx + 196, floorY - 26);
}

/** A pyramid of balls on a plank tray between two crate bookends, begging to be wrecked. */
export function buildPyramid(world, cx = 930) {
  const r = 21, floorY = STAGE.groundTop;
  world.spawn('plank', cx, floorY - 8.5, { length: 330 });
  world.spawn('box', cx - 188, floorY - CRATE / 2);
  world.spawn('box', cx + 188, floorY - CRATE / 2);
  const baseY = floorY - 17;
  for (let row = 0; row < 5; row++) {
    const n = 5 - row;
    const y = baseY - r - row * (r * 1.83);
    for (let i = 0; i < n; i++) {
      const x = cx + (i - (n - 1) / 2) * (r * 2 + 1.5);
      world.spawn('ball', x, y, { radius: r });
    }
  }
  world.spawn('penta', cx + 252, floorY - 26);
}

/** Rain `count` random pieces over the stage. */
export function rainPieces(world, count = 18) {
  const kinds = ['box', 'ball', 'tri', 'penta', 'plank'];
  for (let i = 0; i < count; i++) {
    const kind = pick(world.rng, kinds);
    const x = 90 + world.rng() * (STAGE.width - 180);
    const y = -40 - i * 46 - world.rng() * 60;
    const b = world.spawn(kind, x, y, { angle: world.rng() * 0.8 - 0.4 });
    b.va = (world.rng() - 0.5) * 2.4;
  }
}

/** Hurl a heavy wrecking ball in from the left at tower height. */
export function launchWreckingBall(world, targetX = 420) {
  const ball = world.spawn('heavy', 60, STAGE.groundTop - 250, { radius: 32 });
  ball.vx = 660;
  ball.vy = -40;
  ball.va = 5;
  return ball;
}
