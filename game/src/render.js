// render.js — drawing only: the world in, pixels out. Everything is drawn in the
// stage's 1280x720 coordinates; main.js sets the letterbox transform and the shake.

import { STAGE, PALETTE } from './config.js';
import { SHAPE_CIRCLE } from './physics.js';

/** The whole frame: sky, stage, pieces, particles, and any overlay banner. */
export function draw(ctx, world, overlay) {
  drawSky(ctx);
  drawGround(ctx);
  for (const b of world.bodies) drawShadow(ctx, b);
  for (const b of world.bodies) drawBody(ctx, b, b === overlay?.dragBody);
  drawParticles(ctx, world);
  if (overlay?.title) drawTitle(ctx, overlay.title, overlay.subtitle);
  if (overlay?.banner) drawBanner(ctx, overlay.banner);
}

function drawSky(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, STAGE.height);
  g.addColorStop(0, '#5ea9ef');
  g.addColorStop(0.72, '#a8d4f8');
  g.addColorStop(1, '#dff2ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  // Sun and a few flat clouds.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(1150, 88, 40, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,77,.35)';
  ctx.beginPath(); ctx.arc(1150, 88, 58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  for (const [x, y, s] of [[180, 84, 1], [520, 130, 0.7], [830, 66, 0.85], [300, 190, 0.5]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 58 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 34 * s, y + 4 * s, 40 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 36 * s, y + 5 * s, 36 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#8fd0a0';
  ctx.beginPath();
  ctx.ellipse(140, STAGE.groundTop + 26, 330, 92, 0, Math.PI, Math.PI * 2);
  ctx.ellipse(1120, STAGE.groundTop + 30, 380, 110, 0, Math.PI, Math.PI * 2);
  ctx.fill();
}

function drawGround(ctx) {
  const y = STAGE.groundTop;
  ctx.fillStyle = '#7c5a38';
  ctx.fillRect(0, y, STAGE.width, STAGE.height - y);
  ctx.fillStyle = '#97744a';
  ctx.fillRect(0, y, STAGE.width, 10);
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  for (let x = 24; x < STAGE.width; x += 92) ctx.fillRect(x, y + 20, 44, 5);
}

function bodyPath(ctx, b) {
  ctx.beginPath();
  if (b.shape === SHAPE_CIRCLE) {
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
  } else {
    const vs = b.verts;
    ctx.moveTo(vs[0].x, vs[0].y);
    for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x, vs[i].y);
    ctx.closePath();
  }
}

function drawShadow(ctx, b) {
  ctx.save();
  ctx.translate(b.x + 5, b.y + 8);
  ctx.rotate(b.angle);
  ctx.fillStyle = 'rgba(20,26,54,.18)';
  bodyPath(ctx, b);
  ctx.fill();
  ctx.restore();
}

function drawBody(ctx, b, highlighted) {
  const pal = PALETTE[b.kind] ?? PALETTE.box;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  bodyPath(ctx, b);
  ctx.fillStyle = pal.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = highlighted ? '#ffffff' : pal.edge;
  ctx.stroke();
  ctx.clip();
  if (b.kind === 'box') {
    ctx.strokeStyle = 'rgba(146,90,0,.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-23, -23); ctx.lineTo(23, 23);
    ctx.moveTo(23, -23); ctx.lineTo(-23, 23);
    ctx.stroke();
  } else if (b.kind === 'plank') {
    ctx.strokeStyle = 'rgba(120,72,20,.4)';
    ctx.lineWidth = 2;
    const half = (b.verts[1].x - b.verts[0].x) / 2;
    ctx.beginPath();
    ctx.moveTo(-half + 8, -3.5); ctx.lineTo(half - 8, -3.5);
    ctx.moveTo(-half + 8, 3.5); ctx.lineTo(half - 14, 3.5);
    ctx.stroke();
  } else if (b.shape === SHAPE_CIRCLE) {
    // A stripe and a shine, so spin reads at a glance.
    ctx.fillStyle = pal.edge;
    ctx.beginPath(); ctx.arc(b.radius * 0.42, 0, b.radius * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(-b.radius * 0.36, -b.radius * 0.4, b.radius * 0.2, 0, Math.PI * 2); ctx.fill();
    if (b.kind === 'heavy') {
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        ctx.beginPath(); ctx.arc(dx * b.radius, dy * b.radius, 3.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else {
    // Inner outline for the chunky shapes.
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const vs = b.verts;
    ctx.moveTo(vs[0].x * 0.68, vs[0].y * 0.68);
    for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x * 0.68, vs[i].y * 0.68);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
  if (b.sleeping) return;
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    const t = 1 - p.age / p.life;
    ctx.globalAlpha = Math.max(0, t);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTitle(ctx, title, subtitle) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 74px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#1d2145';
  ctx.fillStyle = '#ffd94d';
  const x = STAGE.width / 2, y = 128;
  ctx.strokeText(title, x, y);
  ctx.fillText(title, x, y);
  if (subtitle) {
    ctx.font = '700 25px "Avenir Next", "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(subtitle).width + 44;
    ctx.fillStyle = 'rgba(13,16,32,.78)';
    roundRect(ctx, x - w / 2, y + 22, w, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#eef1ff';
    ctx.fillText(subtitle, x, y + 53);
  }
  ctx.restore();
}

function drawBanner(ctx, text) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '900 54px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#5c1608';
  ctx.fillStyle = '#ffcf4d';
  ctx.strokeText(text, STAGE.width / 2, 110);
  ctx.fillText(text, STAGE.width / 2, 110);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
