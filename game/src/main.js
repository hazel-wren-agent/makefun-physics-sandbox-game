// main.js — boot and the one loop: wire the toolbar, run the world in fixed steps,
// and draw. With ?shot=<name> it instead stages that screenshot scene, steps it a
// fixed number of times and draws a single deterministic frame.

import { STAGE, STEP } from './config.js';
import { World, buildCastle, buildPyramid, launchWreckingBall, rainPieces } from './world.js';
import { makeRng } from './random.js';
import { Input } from './input.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const countEl = document.getElementById('count');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 1) || 1;

// The letterbox view: how the 1280x720 stage maps into the canvas, in CSS pixels.
const view = { scale: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };

function resize() {
  const rect = canvas.getBoundingClientRect();
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  view.w = rect.width; view.h = rect.height;
  canvas.width = Math.round(rect.width * view.dpr);
  canvas.height = Math.round(rect.height * view.dpr);
  view.scale = Math.min(rect.width / STAGE.width, rect.height / STAGE.height);
  view.ox = (rect.width - STAGE.width * view.scale) / 2;
  view.oy = (rect.height - STAGE.height * view.scale) / 2;
}

function toWorld(cssX, cssY) {
  return { x: (cssX - view.ox) / view.scale, y: (cssY - view.oy) / view.scale };
}

function renderFrame(world, overlay, input) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1020';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const shakeX = world.shake ? (Math.random() - 0.5) * world.shake : 0;
  const shakeY = world.shake ? (Math.random() - 0.5) * world.shake : 0;
  const s = view.dpr * view.scale;
  ctx.setTransform(s, 0, 0, s, view.dpr * (view.ox + shakeX * view.scale), view.dpr * (view.oy + shakeY * view.scale));
  draw(ctx, world, { ...overlay, dragBody: input?.dragBody ?? null });
}

if (shotName !== null) {
  // Screenshot mode: one staged, deterministic frame.
  resize();
  const { world, overlay } = stageShot(shotName, seed);
  renderFrame(world, overlay, null);
  window.__shotReady = true;
} else {
  const world = new World(makeRng((Date.now() % 100000) + 7));
  buildCastle(world);
  buildPyramid(world);
  const input = new Input(canvas, world, toWorld);
  let paused = false;

  const toolButtons = [...document.querySelectorAll('button.tool')];
  const selectTool = (tool) => {
    input.setTool(tool);
    for (const b of toolButtons) b.classList.toggle('on', b.dataset.tool === tool);
  };
  for (const b of toolButtons) b.addEventListener('click', () => selectTool(b.dataset.tool));

  document.getElementById('btn-tower').addEventListener('click', () => buildCastle(world, 200 + Math.random() * 800));
  document.getElementById('btn-pyramid').addEventListener('click', () => buildPyramid(world, 200 + Math.random() * 800));
  document.getElementById('btn-rain').addEventListener('click', () => rainPieces(world, 18));
  document.getElementById('btn-wreck').addEventListener('click', () => launchWreckingBall(world));
  const gravityBtn = document.getElementById('btn-gravity');
  const gravityNames = { 1: '🌍 Gravity: On', 0: '🌍 Gravity: Off', '-1': '🌍 Gravity: Flip' };
  gravityBtn.addEventListener('click', () => {
    world.gravityMode = world.gravityMode === 1 ? 0 : world.gravityMode === 0 ? -1 : 1;
    gravityBtn.textContent = gravityNames[String(world.gravityMode)];
    for (const b of world.bodies) b.wake();
  });
  const pauseBtn = document.getElementById('btn-pause');
  const setPaused = (p) => {
    paused = p;
    pauseBtn.textContent = paused ? '▶️ Play' : '⏸️ Pause';
  };
  pauseBtn.addEventListener('click', () => setPaused(!paused));
  document.getElementById('btn-clear').addEventListener('click', () => world.clear());

  const toolKeys = ['box', 'ball', 'tri', 'penta', 'plank', 'drag', 'bomb', 'erase'];
  window.addEventListener('keydown', (e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= toolKeys.length) selectTool(toolKeys[n - 1]);
    else if (e.key === 'g' || e.key === 'G') gravityBtn.click();
    else if (e.key === 'p' || e.key === 'P') setPaused(!paused);
    else if (e.key === 'c' || e.key === 'C') world.clear();
  });

  resize();
  window.addEventListener('resize', () => {
    resize();
    renderFrame(world, {}, input);
  });

  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    if (!paused) {
      input.update(elapsed);
      accumulator += elapsed;
      while (accumulator >= STEP) {
        world.step();
        accumulator -= STEP;
      }
    }
    renderFrame(world, {}, input);
    const label = `Pieces: ${world.pieces}`;
    if (countEl.textContent !== label) {
      countEl.textContent = label;
      statusEl.textContent = label;
    }
  };
  requestAnimationFrame(frame);
}
