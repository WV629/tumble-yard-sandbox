// TumbleYard input: one job — turn mouse and keyboard into build actions.
// Tools: beam (drag between anchors), rope, erase, grab, explode, and spawn
// buttons for crate / ball / boulder / TNT / balloon / car / rocket. The
// pointer also pans (right-drag or space-drag) and zooms (wheel).
import { COST } from './world.js';

export const TOOLS = [
  { id: 'beam-wood', label: 'Wood beam', key: '1', cost: COST.wood, mat: 'wood', kind: 'beam' },
  { id: 'beam-steel', label: 'Steel beam', key: '2', cost: COST.steel, mat: 'steel', kind: 'beam' },
  { id: 'rope', label: 'Rope', key: '3', cost: COST.rope, mat: 'rope', kind: 'rope' },
  { id: 'crate', label: 'Crate', key: '4', cost: COST.crate, kind: 'spawn', spawn: 'crate' },
  { id: 'ball', label: 'Ball', key: '5', cost: COST.ball, kind: 'spawn', spawn: 'ball' },
  { id: 'boulder', label: 'Boulder', key: '6', cost: COST.boulder, kind: 'spawn', spawn: 'boulder' },
  { id: 'balloon', label: 'Balloon', key: '7', cost: COST.balloon, kind: 'spawn', spawn: 'balloon' },
  { id: 'tnt', label: 'TNT', key: '8', cost: COST.tnt, kind: 'spawn', spawn: 'tnt' },
  { id: 'car', label: 'Truck', key: '9', cost: COST.car, kind: 'spawn', spawn: 'car' },
  { id: 'rocket', label: 'Rocket', key: '0', cost: COST.rocket, kind: 'spawn', spawn: 'rocket' },
  { id: 'grab', label: 'Grab', key: 'g', kind: 'grab' },
  { id: 'erase', label: 'Erase', key: 'e', kind: 'erase' },
  { id: 'bomb', label: 'Detonate', key: 'x', kind: 'bomb' },
];

export class Input {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks; // {world, renderer, onTool, onSpend, sfx}
    this.tool = TOOLS[0];
    this.drag = null;   // {x1,y1,x2,y2} in world coords while beaming
    this.grabbed = null;
    this.panning = null;
    this.spaceDown = false;
    this.mouse = { x: 0, y: 0, wx: 0, wy: 0, down: false };
    this.preview = null;
    this.bind();
  }

  toWorld(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const px = cx - r.left;
    const py = cy - r.top;
    const { cam } = this.hooks.renderer;
    return {
      x: cam.cx + (px - this.canvas.width / 2) / cam.scale,
      y: cam.cy + (py - this.canvas.height / 2) / cam.scale,
    };
  }

  setTool(id) {
    const t = TOOLS.find((x) => x.id === id) ?? TOOLS[0];
    this.tool = t;
    this.drag = null;
    this.preview = null;
    this.hooks.onTool?.(t);
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (ev) => ev.preventDefault());
    c.addEventListener('pointerdown', (ev) => {
      c.setPointerCapture(ev.pointerId);
      const w = this.toWorld(ev.clientX, ev.clientY);
      this.mouse.down = true;
      this.mouse.wx = w.x;
      this.mouse.wy = w.y;
      if (ev.button === 2 || this.spaceDown) {
        this.panning = { x: ev.clientX, y: ev.clientY, cx: this.hooks.renderer.cam.cx, cy: this.hooks.renderer.cam.cy };
        return;
      }
      const world = this.hooks.world;
      const t = this.tool;
      if (t.kind === 'beam' || t.kind === 'rope') {
        this.drag = { x1: w.x, y1: w.y, x2: w.x, y2: w.y };
      } else if (t.kind === 'spawn') {
        this.spawnAt(t.spawn, w.x, w.y);
      } else if (t.kind === 'grab') {
        this.grabbed = world.engine.nearestPoint(w.x, w.y, 40);
      } else if (t.kind === 'erase') {
        world.eraseAt(w.x, w.y, 34);
        this.hooks.sfx?.('erase');
      } else if (t.kind === 'bomb') {
        world.explodeAt(w.x, w.y);
        this.hooks.sfx?.('boom');
      }
    });
    c.addEventListener('pointermove', (ev) => {
      const w = this.toWorld(ev.clientX, ev.clientY);
      this.mouse.x = ev.clientX;
      this.mouse.y = ev.clientY;
      this.mouse.wx = w.x;
      this.mouse.wy = w.y;
      if (this.panning) {
        const cam = this.hooks.renderer.cam;
        cam.cx = this.panning.cx - (ev.clientX - this.panning.x) / cam.scale;
        cam.cy = this.panning.cy - (ev.clientY - this.panning.y) / cam.scale;
        return;
      }
      if (this.drag) {
        this.drag.x2 = w.x;
        this.drag.y2 = w.y;
        const len = Math.hypot(this.drag.x2 - this.drag.x1, this.drag.y2 - this.drag.y1);
        this.preview = {
          kind: 'beam',
          x1: this.drag.x1, y1: this.drag.y1,
          x2: this.drag.x2, y2: this.drag.y2,
          valid: len >= 18,
          label: this.tool.kind === 'rope' ? 'rope' : `${this.tool.mat} beam · $${Math.max(1, Math.round(this.tool.cost * (len / 80)))}`,
        };
      } else if (this.grabbed) {
        const p = this.grabbed;
        p.x = w.x;
        p.y = w.y;
        p.px = w.x;
        p.py = w.y;
      } else if (this.tool.kind === 'spawn') {
        this.preview = { kind: 'spawn', x: w.x, y: w.y, r: this.tool.spawn === 'boulder' ? 26 : 22 };
      } else {
        this.preview = null;
      }
    });
    const endDrag = (ev) => {
      this.mouse.down = false;
      if (this.panning) { this.panning = null; return; }
      if (this.drag) {
        const d = this.drag;
        const world = this.hooks.world;
        const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
        if (len >= 18) {
          const cost = this.tool.kind === 'rope'
            ? world.addRope(d.x1, d.y1, d.x2, d.y2)
            : world.addBeam(d.x1, d.y1, d.x2, d.y2, this.tool.mat);
          if (cost > 0) {
            this.hooks.onSpend?.(cost);
            this.hooks.sfx?.('place');
          }
        }
        this.drag = null;
        this.preview = null;
      }
      this.grabbed = null;
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
    c.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const cam = this.hooks.renderer.cam;
      const before = this.toWorld(ev.clientX, ev.clientY);
      cam.scale = Math.max(0.35, Math.min(1.6, cam.scale * (ev.deltaY < 0 ? 1.12 : 0.89)));
      const after = this.toWorld(ev.clientX, ev.clientY);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
    }, { passive: false });

    window.addEventListener('keydown', (ev) => {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT')) return;
      if (ev.code === 'Space') { this.spaceDown = true; ev.preventDefault(); return; }
      const t = TOOLS.find((x) => x.key === ev.key);
      if (t) this.setTool(t.id);
      if (ev.key === 'p' || ev.key === 'P') this.hooks.onPause?.();
      if (ev.key === 'r' || ev.key === 'R') this.hooks.onReset?.();
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.code === 'Space') this.spaceDown = false;
    });
  }

  spawnAt(kind, x, y) {
    const world = this.hooks.world;
    let prop = null;
    if (kind === 'crate') prop = world.spawnCrate(x, y);
    else if (kind === 'ball') prop = world.spawnBall(x, y);
    else if (kind === 'boulder') prop = world.spawnBoulder(x, y);
    else if (kind === 'balloon') prop = world.spawnBalloon(x, y);
    else if (kind === 'tnt') prop = world.spawnTNT(x, y);
    else if (kind === 'car') prop = world.spawnCar(x, y, 1);
    else if (kind === 'rocket') prop = world.spawnRocket(x, y);
    if (prop) {
      this.hooks.onSpend?.(0);
      this.hooks.sfx?.('place');
    }
  }
}
