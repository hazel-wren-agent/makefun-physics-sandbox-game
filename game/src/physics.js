// physics.js — a small impulse physics engine for circles and convex polygons:
// SAT narrow phase, sequential impulses with friction and restitution, positional
// correction, and sleep so tall stacks settle instead of jittering forever.

export const SHAPE_CIRCLE = 'circle';
export const SHAPE_POLY = 'poly';

let nextId = 1;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

/** A rigid body: a circle or a convex polygon given by local vertices around its centre. */
export class Body {
  constructor({ x, y, angle = 0, shape, radius = 0, verts = null, density = 1, friction = 0.55, restitution = 0.12, kind = 'box', isStatic = false }) {
    this.id = nextId++;
    this.x = x; this.y = y; this.angle = angle;
    this.vx = 0; this.vy = 0; this.va = 0;
    this.shape = shape; this.radius = radius; this.verts = verts;
    this.kind = kind; this.friction = friction; this.restitution = restitution;
    this.isStatic = isStatic;
    let mass, inertia;
    if (shape === SHAPE_CIRCLE) {
      mass = Math.PI * radius * radius * density / 1000;
      inertia = 0.5 * mass * radius * radius;
    } else {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const v of verts) {
        minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
        minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
      }
      const w = maxX - minX, h = maxY - minY;
      mass = w * h * density / 1000;
      inertia = mass * (w * w + h * h) / 12;
    }
    this.invMass = isStatic ? 0 : 1 / Math.max(0.05, mass);
    this.invInertia = isStatic ? 0 : 1 / Math.max(1, inertia);
    this.sleeping = false;
    this.sleepTime = 0;
    this.worldVerts = verts ? verts.map(() => ({ x: 0, y: 0 })) : null;
    this.aabb = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    this.updateDerived();
  }

  /** Recompute world-space vertices and the bounding box after any move. */
  updateDerived() {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    if (this.shape === SHAPE_POLY) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < this.verts.length; i++) {
        const v = this.verts[i], w = this.worldVerts[i];
        w.x = this.x + v.x * c - v.y * s;
        w.y = this.y + v.x * s + v.y * c;
        minX = Math.min(minX, w.x); maxX = Math.max(maxX, w.x);
        minY = Math.min(minY, w.y); maxY = Math.max(maxY, w.y);
      }
      this.aabb.minX = minX; this.aabb.maxX = maxX; this.aabb.minY = minY; this.aabb.maxY = maxY;
    } else {
      this.aabb.minX = this.x - this.radius; this.aabb.maxX = this.x + this.radius;
      this.aabb.minY = this.y - this.radius; this.aabb.maxY = this.y + this.radius;
    }
  }

  wake() {
    this.sleeping = false;
    this.sleepTime = 0;
  }

  /** Velocity of the material point at world offset (rx, ry) from the centre. */
  pointVelocity(rx, ry) {
    return { x: this.vx - this.va * ry, y: this.vy + this.va * rx };
  }
}

/** A contact between two bodies: unit normal from a to b, depth, and the contact point. */
function makeContact(a, b, nx, ny, depth, px, py) {
  return { a, b, nx, ny, depth, px, py, jn: 0, jt: 0, restitution: Math.max(a.restitution, b.restitution), friction: Math.sqrt(a.friction * b.friction), restBias: 0 };
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const rr = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  return makeContact(a, b, nx, ny, rr - d, a.x + nx * a.radius, a.y + ny * a.radius);
}

function closestPointOnPoly(poly, px, py) {
  let best = null, bestD2 = Infinity;
  const vs = poly.worldVerts;
  for (let i = 0; i < vs.length; i++) {
    const p = vs[i], q = vs[(i + 1) % vs.length];
    const ex = q.x - p.x, ey = q.y - p.y;
    const len2 = ex * ex + ey * ey || 1;
    let t = ((px - p.x) * ex + (py - p.y) * ey) / len2;
    t = clamp(t, 0, 1);
    const cx = p.x + ex * t, cy = p.y + ey * t;
    const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d2 < bestD2) { bestD2 = d2; best = { x: cx, y: cy }; }
  }
  return { point: best, d2: bestD2 };
}

function pointInPoly(poly, px, py) {
  const vs = poly.worldVerts;
  let sign = 0;
  for (let i = 0; i < vs.length; i++) {
    const p = vs[i], q = vs[(i + 1) % vs.length];
    const c = cross(q.x - p.x, q.y - p.y, px - p.x, py - p.y);
    if (c !== 0) {
      const s = Math.sign(c);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

function collideCirclePoly(circle, poly, flip) {
  const { point, d2 } = closestPointOnPoly(poly, circle.x, circle.y);
  const inside = pointInPoly(poly, circle.x, circle.y);
  let nx, ny, depth, px, py;
  if (inside) {
    // Centre inside the polygon: push out along the closest edge direction.
    nx = circle.x - point.x; ny = circle.y - point.y;
    const d = Math.hypot(nx, ny) || 0.0001;
    nx /= d; ny /= d;
    depth = circle.radius + d;
    px = point.x; py = point.y;
  } else {
    const d = Math.sqrt(d2);
    if (d >= circle.radius) return null;
    nx = (circle.x - point.x) / (d || 0.0001); ny = (circle.y - point.y) / (d || 0.0001);
    depth = circle.radius - d;
    px = point.x; py = point.y;
  }
  // Normal must run from a to b in the caller's order.
  if (!flip) return makeContact(circle, poly, -nx, -ny, depth, px, py);
  return makeContact(poly, circle, nx, ny, depth, px, py);
}

/** Support point of a polygon furthest along (dx, dy). */
function support(poly, dx, dy) {
  let best = poly.worldVerts[0], bestDot = -Infinity;
  for (const v of poly.worldVerts) {
    const d = v.x * dx + v.y * dy;
    if (d > bestDot) { bestDot = d; best = v; }
  }
  return best;
}

function collidePolyPoly(a, b) {
  let minDepth = Infinity, bestNx = 0, bestNy = 0;
  for (const poly of [a, b]) {
    const vs = poly.worldVerts;
    for (let i = 0; i < vs.length; i++) {
      const p = vs[i], q = vs[(i + 1) % vs.length];
      let nx = -(q.y - p.y), ny = q.x - p.x;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len; ny /= len;
      // Orient the axis from a toward b.
      if (nx * (b.x - a.x) + ny * (b.y - a.y) < 0) { nx = -nx; ny = -ny; }
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const v of a.worldVerts) { const d = v.x * nx + v.y * ny; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
      for (const v of b.worldVerts) { const d = v.x * nx + v.y * ny; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
      const depth = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (depth < 0) return null;
      if (depth < minDepth) { minDepth = depth; bestNx = nx; bestNy = ny; }
    }
  }
  // Contact points are the corners of either polygon that lie inside the other —
  // two for a face resting on a face, which is what keeps a stack from tipping.
  // A pure edge crossing has none inside and falls back to the supports' midpoint.
  const inside = [];
  for (const v of b.worldVerts) if (pointInPoly(a, v.x, v.y)) inside.push(v);
  for (const v of a.worldVerts) if (pointInPoly(b, v.x, v.y)) inside.push(v);
  if (inside.length === 0) {
    const pa = support(a, bestNx, bestNy);
    const pb = support(b, -bestNx, -bestNy);
    return [makeContact(a, b, bestNx, bestNy, minDepth, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2)];
  }
  // More than two corners inside happens when two faces lie flush: each body offers
  // its own pair. Cluster by projection along the tangent and average each end, so
  // the two contacts land mid-face at each end — never on a diagonal, which would
  // torque the pair apart.
  let chosen = inside;
  if (inside.length > 2) {
    const tx = -bestNy, ty = bestNx;
    let minP = Infinity, maxP = -Infinity;
    for (const v of inside) {
      const p = v.x * tx + v.y * ty;
      minP = Math.min(minP, p); maxP = Math.max(maxP, p);
    }
    const average = (list) => ({
      x: list.reduce((s, v) => s + v.x, 0) / list.length,
      y: list.reduce((s, v) => s + v.y, 0) / list.length,
    });
    const lo = inside.filter((v) => v.x * tx + v.y * ty <= minP + 4);
    const hi = inside.filter((v) => v.x * tx + v.y * ty >= maxP - 4);
    chosen = maxP - minP < 4 ? [average(inside)] : [average(lo), average(hi)];
  }
  return chosen.map((p) => makeContact(a, b, bestNx, bestNy, minDepth, p.x, p.y));
}

/** All contacts between two bodies (one or two), or null when they do not touch. */
export function collide(a, b) {
  if (a.aabb.maxX < b.aabb.minX || b.aabb.maxX < a.aabb.minX || a.aabb.maxY < b.aabb.minY || b.aabb.maxY < a.aabb.minY) return null;
  if (a.shape === SHAPE_CIRCLE && b.shape === SHAPE_CIRCLE) {
    const c = collideCircleCircle(a, b);
    return c ? [c] : null;
  }
  if (a.shape === SHAPE_CIRCLE) {
    const c = collideCirclePoly(a, b, false);
    return c ? [c] : null;
  }
  if (b.shape === SHAPE_CIRCLE) {
    const c = collideCirclePoly(b, a, true);
    return c ? [c] : null;
  }
  return collidePolyPoly(a, b);
}

/** Apply one contact's accumulated normal + friction impulse for this iteration. */
function solveContact(c) {
  const { a, b } = c;
  const rax = c.px - a.x, ray = c.py - a.y;
  const rbx = c.px - b.x, rby = c.py - b.y;
  const rvx = (b.vx - b.va * rby) - (a.vx - a.va * ray);
  const rvy = (b.vy + b.va * rbx) - (a.vy + a.va * rax);
  const rnA = cross(rax, ray, c.nx, c.ny), rnB = cross(rbx, rby, c.nx, c.ny);
  const kn = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB;
  if (kn === 0) return;
  const vn = rvx * c.nx + rvy * c.ny;
  let dJn = (-vn + c.restBias) / kn;
  const newJn = Math.max(0, c.jn + dJn);
  dJn = newJn - c.jn;
  c.jn = newJn;
  applyImpulse(c, c.nx * dJn, c.ny * dJn, rax, ray, rbx, rby);
  // Friction, recomputed with the fresh relative velocity and clamped by the normal load.
  const rvx2 = (b.vx - b.va * rby) - (a.vx - a.va * ray);
  const rvy2 = (b.vy + b.va * rbx) - (a.vy + a.va * rax);
  const tx = -c.ny, ty = c.nx;
  const rtA = cross(rax, ray, tx, ty), rtB = cross(rbx, rby, tx, ty);
  const kt = a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB;
  if (kt === 0) return;
  const vt = rvx2 * tx + rvy2 * ty;
  let dJt = -vt / kt;
  const maxF = c.friction * c.jn;
  const newJt = clamp(c.jt + dJt, -maxF, maxF);
  dJt = newJt - c.jt;
  c.jt = newJt;
  applyImpulse(c, tx * dJt, ty * dJt, rax, ray, rbx, rby);
}

function applyImpulse(c, ix, iy, rax, ray, rbx, rby) {
  const { a, b } = c;
  if (!a.isStatic) {
    a.vx -= ix * a.invMass; a.vy -= iy * a.invMass;
    a.va -= a.invInertia * cross(rax, ray, ix, iy);
  }
  if (!b.isStatic) {
    b.vx += ix * b.invMass; b.vy += iy * b.invMass;
    b.va += b.invInertia * cross(rbx, rby, ix, iy);
  }
}

/**
 * Advance the world one substep: integrate, find contacts, solve them, correct
 * positions, then let slow bodies fall asleep. `gravity` is signed px/s^2.
 */
export function stepWorld(bodies, dt, gravity, iterations) {
  for (const b of bodies) {
    if (b.isStatic || b.sleeping) continue;
    b.vy += gravity * dt;
    b.vx *= 0.999; b.vy *= 0.999; b.va *= 0.995;
    b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.va * dt;
    b.updateDerived();
  }
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.sleeping && b.sleeping) continue;
      if (a.invMass === 0 && b.invMass === 0) continue;
      const found = collide(a, b);
      if (found) contacts.push(...found);
    }
  }
  // Restitution bias from the approach speed at first touch this substep.
  for (const c of contacts) {
    const rvx = (c.b.vx - c.b.va * (c.py - c.b.y)) - (c.a.vx - c.a.va * (c.py - c.a.y));
    const rvy = (c.b.vy + c.b.va * (c.px - c.b.x)) - (c.a.vy + c.a.va * (c.px - c.a.x));
    const vn = rvx * c.nx + rvy * c.ny;
    c.restBias = vn < -80 ? -c.restitution * vn : 0;
    // A moving body wakes the one it hits.
    const speedA = Math.abs(c.a.vx) + Math.abs(c.a.vy);
    const speedB = Math.abs(c.b.vx) + Math.abs(c.b.vy);
    if (c.a.sleeping && speedB > 60) c.a.wake();
    if (c.b.sleeping && speedA > 60) c.b.wake();
  }
  for (let it = 0; it < iterations; it++) {
    for (const c of contacts) solveContact(c);
  }
  // Positional correction: sink the overlap out along the normal, split by mass.
  for (const c of contacts) {
    const total = c.a.invMass + c.b.invMass;
    if (total === 0) continue;
    const corr = Math.max(c.depth - 0.5, 0) * 0.7 / total;
    if (!c.a.isStatic && !c.a.sleeping) { c.a.x -= c.nx * corr * c.a.invMass; c.a.y -= c.ny * corr * c.a.invMass; }
    if (!c.b.isStatic && !c.b.sleeping) { c.b.x += c.nx * corr * c.b.invMass; c.b.y += c.ny * corr * c.b.invMass; }
    c.a.updateDerived(); c.b.updateDerived();
  }
  // Sleep: slow bodies under a gentle load nod off so stacks stand still.
  for (const b of bodies) {
    if (b.isStatic || b.sleeping) continue;
    const speed2 = b.vx * b.vx + b.vy * b.vy;
    if (speed2 < 30 * 30 && Math.abs(b.va) < 0.25) {
      b.sleepTime += dt;
      if (b.sleepTime > 0.55) {
        b.sleeping = true;
        b.vx = 0; b.vy = 0; b.va = 0;
      }
    } else {
      b.sleepTime = 0;
    }
  }
}
