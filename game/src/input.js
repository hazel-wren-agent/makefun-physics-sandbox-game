// input.js — the pointer tools: drop pieces, grab and throw them, detonate bombs,
// erase. Owns the pointer state and the piece being dragged; main.js calls update()
// once a frame so a held pointer keeps spawning and a drag stays springy.

export const SPAWN_TOOLS = ['box', 'ball', 'tri', 'penta', 'plank'];
const SPAWN_INTERVAL = 0.14;
const BOMB_INTERVAL = 0.28;

export class Input {
  /**
   * @param canvas the game canvas
   * @param world the World pieces are added to
   * @param toWorld converts client (CSS pixel) coordinates to stage coordinates
   */
  constructor(canvas, world, toWorld) {
    this.canvas = canvas;
    this.world = world;
    this.toWorld = toWorld;
    this.tool = 'box';
    this.pointer = { x: 0, y: 0, down: false };
    this.dragBody = null;
    this.dragDx = 0;
    this.dragDy = 0;
    this.spawnClock = 0;
    this.bombClock = 0;

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.movePointer(e);
      this.pointer.down = true;
      this.actAtPointer(true);
    });
    canvas.addEventListener('pointermove', (e) => this.movePointer(e));
    const release = () => {
      this.pointer.down = false;
      this.dragBody = null;
      this.spawnClock = 0;
      this.bombClock = 0;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  movePointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    const p = this.toWorld(e.clientX - rect.left, e.clientY - rect.top);
    this.pointer.x = p.x;
    this.pointer.y = p.y;
  }

  setTool(tool) {
    this.tool = tool;
    this.dragBody = null;
  }

  /** One press of the current tool at the pointer. */
  actAtPointer(fresh) {
    const { x, y } = this.pointer;
    const world = this.world;
    if (SPAWN_TOOLS.includes(this.tool)) {
      world.spawn(this.tool, x, Math.min(y, 640));
      this.spawnClock = SPAWN_INTERVAL;
    } else if (this.tool === 'drag') {
      const body = world.pieceAt(x, y);
      if (body) {
        body.wake();
        this.dragBody = body;
        this.dragDx = body.x - x;
        this.dragDy = body.y - y;
      }
    } else if (this.tool === 'bomb') {
      world.explode(x, y);
      this.bombClock = BOMB_INTERVAL;
    } else if (this.tool === 'erase') {
      const body = world.pieceAt(x, y);
      if (body) world.remove(body);
    }
  }

  /** Per-frame: hold-to-spawn, hold-to-detonate, drag-erase, and the drag spring. */
  update(dt) {
    const { x, y, down } = this.pointer;
    if (down && SPAWN_TOOLS.includes(this.tool)) {
      this.spawnClock -= dt;
      if (this.spawnClock <= 0) {
        this.world.spawn(this.tool, x, Math.min(y, 640));
        this.spawnClock = SPAWN_INTERVAL;
      }
    } else if (down && this.tool === 'bomb') {
      this.bombClock -= dt;
      if (this.bombClock <= 0) {
        this.world.explode(x, y);
        this.bombClock = BOMB_INTERVAL;
      }
    } else if (down && this.tool === 'erase') {
      const body = this.world.pieceAt(x, y);
      if (body) this.world.remove(body);
    }
    const b = this.dragBody;
    if (b) {
      if (!this.world.bodies.includes(b)) {
        this.dragBody = null;
        return;
      }
      b.wake();
      const tx = x + this.dragDx, ty = y + this.dragDy;
      const k = 16;
      let vx = (tx - b.x) * k, vy = (ty - b.y) * k;
      const speed = Math.hypot(vx, vy), max = 1800;
      if (speed > max) { vx = vx / speed * max; vy = vy / speed * max; }
      b.vx = vx; b.vy = vy;
      b.va *= 0.82;
    }
  }
}
