// shots.js — the screenshot scenes behind ?shot=start|play|end|chaos. Each builds the
// real opening scene and plays the real physics forward a fixed number of steps, so
// the frame is what a short session really looks like and a seed always gives the
// same frame: start is the castle standing proud, play catches the wrecking ball
// mid-collapse, end is the bombed aftermath, chaos is a rain of pieces mid-fall.

import { World, buildCastle, buildPyramid, launchWreckingBall, rainPieces } from './world.js';
import { makeRng } from './random.js';

function stepN(world, n) {
  for (let i = 0; i < n; i++) world.step();
}

/** Stage the named scene and return { world, overlay } for render.draw. */
export function stageShot(name, seed = 1) {
  const world = new World(makeRng(seed * 7919 + 11));
  buildCastle(world);
  buildPyramid(world);
  if (name === 'play') {
    launchWreckingBall(world);
    stepN(world, 47);
    return { world, overlay: {} };
  }
  if (name === 'end') {
    stepN(world, 30);
    world.explode(420, 636, 215, 1250);
    stepN(world, 135);
    return { world, overlay: { banner: 'TOTAL WRECKAGE!' } };
  }
  if (name === 'chaos') {
    stepN(world, 20);
    rainPieces(world, 16);
    stepN(world, 34);
    world.explode(950, 300, 170, 900);
    stepN(world, 7);
    return { world, overlay: {} };
  }
  stepN(world, 45);
  return { world, overlay: { title: 'STACK & SMASH', subtitle: 'Build it tall — then wreck it!' } };
}
