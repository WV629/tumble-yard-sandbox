// TumbleYard physics: a small Verlet point-and-constraint engine.
// Points carry position and previous position (velocity is the difference).
// Links are distance constraints with a material and a breaking strain, so
// wood beams snap, steel holds, and ropes only pull. Balls and wheels are
// points with a radius that collide with static ground segments, with beam
// segments, and with each other. Everything is deterministic for a fixed
// step count and seed: no wall-clock time inside step().
export const GRAVITY = 900;

const ITERATIONS = 5;

export class Engine {
  constructor() {
    this.points = [];   // {x,y,px,py,r,m,inv,pinned,kind,mat,dead,tag}
    this.links = [];    // {a,b,rest,stiff,kind,mat,breakAt,broken}
    this.ground = [];   // {x1,y1,x2,y2,mat} static colliders
    this.events = [];   // {type,x,y,speed,mat} drained by the world each step
    this.gravity = GRAVITY;
    this.wind = 0;      // px/s^2 sideways push (storms, fans)
    this.time = 0;
    this.nextId = 1;
  }

  addPoint(x, y, opts = {}) {
    const p = {
      id: this.nextId += 1,
      x, y, px: x, py: y,
      r: opts.r ?? 4,
      m: opts.m ?? 1,
      inv: 0,
      pinned: !!opts.pinned,
      kind: opts.kind ?? 'point',
      mat: opts.mat ?? 'wood',
      tag: opts.tag ?? '',
      dead: false,
    };
    p.inv = p.pinned ? 0 : 1 / p.m;
    this.points.push(p);
    return p;
  }

  addBall(x, y, r, opts = {}) {
    return this.addPoint(x, y, { ...opts, r, kind: opts.kind ?? 'ball' });
  }

  /** A distance constraint. kind: beam | rod | rope | spring. */
  addLink(a, b, opts = {}) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const rest = opts.rest ?? Math.hypot(dx, dy);
    const link = {
      a, b, rest,
      stiff: opts.stiff ?? 0.9,
      kind: opts.kind ?? 'beam',
      mat: opts.mat ?? 'wood',
      breakAt: opts.breakAt ?? 0.22,
      broken: false,
      // lane: false means the link lives in a parallel plane (a bridge's
      // side truss): balls roll past it and only the deck is the road.
      lane: opts.lane ?? true,
    };
    this.links.push(link);
    return link;
  }

  addGround(x1, y1, x2, y2, mat = 'grass') {
    this.ground.push({ x1, y1, x2, y2, mat });
    return this.ground[this.ground.length - 1];
  }

  removePoint(p) {
    p.dead = true;
    for (const l of this.links) if (l.a === p || l.b === p) l.broken = true;
  }

  /** A rigid box of four points with cross braces. Returns its points. */
  addBox(cx, cy, w, h, opts = {}) {
    const mat = opts.mat ?? 'wood';
    const hw = w / 2;
    const hh = h / 2;
    const tl = this.addPoint(cx - hw, cy - hh, { mat, tag: opts.tag ?? 'box' });
    const tr = this.addPoint(cx + hw, cy - hh, { mat, tag: opts.tag ?? 'box' });
    const br = this.addPoint(cx + hw, cy + hh, { mat, tag: opts.tag ?? 'box' });
    const bl = this.addPoint(cx - hw, cy + hh, { mat, tag: opts.tag ?? 'box' });
    const stiff = opts.stiff ?? 1;
    const breakAt = opts.breakAt ?? 0.3;
    this.addLink(tl, tr, { kind: 'rod', mat, stiff, breakAt });
    this.addLink(tr, br, { kind: 'rod', mat, stiff, breakAt });
    this.addLink(br, bl, { kind: 'rod', mat, stiff, breakAt });
    this.addLink(bl, tl, { kind: 'rod', mat, stiff, breakAt });
    this.addLink(tl, br, { kind: 'rod', mat, stiff: stiff * 0.8, breakAt });
    this.addLink(tr, bl, { kind: 'rod', mat, stiff: stiff * 0.8, breakAt });
    return [tl, tr, br, bl];
  }

  /** A wheel: a ball point with a spin tag, to be driven by the world. */
  addWheel(x, y, r, opts = {}) {
    return this.addBall(x, y, r, { ...opts, kind: 'wheel', mat: opts.mat ?? 'rubber' });
  }

  nearestPoint(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.points) {
      if (p.dead || p.pinned) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  /** Nearest free build anchor: an existing point, or null (caller makes one). */
  anchorNear(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.points) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  explode(x, y, radius, power) {
    let hit = 0;
    for (const p of this.points) {
      if (p.dead || p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.001) continue;
      const f = (1 - d / radius) * power;
      const nx = dx / d;
      const ny = dy / d;
      // Verlet impulse: shove the previous position the other way.
      p.px -= nx * f;
      p.py -= ny * f - f * 0.35;
      hit += 1;
    }
    for (const l of this.links) {
      if (l.broken) continue;
      const mx = (l.a.x + l.b.x) / 2;
      const my = (l.a.y + l.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < radius * 0.85) {
        l.broken = true;
        this.events.push({ type: 'break', x: mx, y: my, mat: l.mat });
      }
    }
    this.events.push({ type: 'explode', x, y, radius, power });
    return hit;
  }

  step(dt) {
    this.time += dt;
    // Integrate once per step (Verlet), then relax the constraints. The
    // solver never re-integrates: re-applying the velocity each substep
    // would double-count it and add energy every step.
    this.integrate(dt);
    for (let i = 0; i < ITERATIONS; i += 1) {
      this.solveLinks();
      this.solveGround();
      this.solveBalls();
      this.solveBeams();
    }
    this.checkBreaks();
    // Sweep dead points/links out.
    if (this.points.some((p) => p.dead)) this.points = this.points.filter((p) => !p.dead);
    if (this.links.some((l) => l.broken)) {
      // Keep broken links out of the solver but remember them this frame.
      this.links = this.links.filter((l) => !l.broken);
    }
  }

  integrate(dt) {
    const g = this.gravity * dt * dt;
    const w = this.wind * dt * dt;
    for (const p of this.points) {
      if (p.pinned || p.dead) continue;
      const vx = (p.x - p.px) * 0.998;
      const vy = (p.y - p.py) * 0.998;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + w;
      p.y += vy + g;
    }
  }

  solveLinks() {
    for (const l of this.links) {
      if (l.broken) continue;
      const { a, b } = l;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.0001) continue;
      if (l.kind === 'rope' && dist <= l.rest) continue;
      const diff = (dist - l.rest) / dist;
      const k = l.stiff * (l.kind === 'spring' ? 0.25 : 1);
      const total = a.inv + b.inv;
      if (total === 0) continue;
      const fa = (a.inv / total) * diff * k;
      const fb = (b.inv / total) * diff * k;
      a.x += dx * fa;
      a.y += dy * fa;
      b.x -= dx * fb;
      b.y -= dy * fb;
    }
  }

  /** Push a point out of a static segment, with a little friction. */
  collideSegment(p, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((p.x - x1) * dx + (p.y - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    let nx = p.x - cx;
    let ny = p.y - cy;
    const d = Math.hypot(nx, ny);
    if (d >= p.r || d < 0.0001) return 0;
    nx /= d; ny /= d;
    const push = p.r - d;
    p.x += nx * push;
    p.y += ny * push;
    // Friction: bleed the tangential slide.
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    const tx = vx - vn * nx;
    const ty = vy - vn * ny;
    p.px = p.x - tx * 0.92 - vn * nx * 0.2;
    p.py = p.y - ty * 0.92 - vn * ny * 0.2;
    return Math.abs(vn);
  }

  solveGround() {
    for (const p of this.points) {
      if (p.dead || p.pinned) continue;
      for (const g of this.ground) {
        const impact = this.collideSegment(p, g.x1, g.y1, g.x2, g.y2);
        if (impact > 260) this.events.push({ type: 'impact', x: p.x, y: p.y, speed: impact, mat: p.mat });
        // Deep recovery: a point that tunnelled clean under a ground
        // segment (an explosion, a heavy chassis landing on it) is past
        // the point where the overlap push can see it. If it is inside
        // the span and close, lift it back to the surface instead of
        // letting it fall forever. Ground only — never beams.
        const dx = g.x2 - g.x1;
        const dy = g.y2 - g.y1;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : ((p.x - g.x1) * dx + (p.y - g.y1) * dy) / len2;
        if (t > 0 && t < 1) {
          const cx = g.x1 + dx * t;
          const cy = g.y1 + dy * t;
          const len = Math.sqrt(len2) || 1;
          let ux = -dy / len;
          let uy = dx / len;
          if (uy > 0) { ux = -ux; uy = -uy; } // the side that points up
          const side = (p.x - cx) * ux + (p.y - cy) * uy;
          if (side < 0 && side > -(p.r + 40)) {
            p.x = cx + ux * p.r;
            p.y = cy + uy * p.r;
            p.px = p.x;
            p.py = p.y;
          }
        }
      }
      // Kill plane far below the world.
      if (p.y > 2400) { p.y = 2400; p.py = p.y; }
    }
  }

  solveBalls() {
    const pts = this.points;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      if (a.dead || a.kind === 'point') continue;
      for (let j = i + 1; j < pts.length; j += 1) {
        const b = pts[j];
        if (b.dead || b.kind === 'point') continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = min - d;
        const total = a.inv + b.inv;
        if (total === 0) continue;
        a.x -= nx * push * (a.inv / total);
        a.y -= ny * push * (a.inv / total);
        b.x += nx * push * (b.inv / total);
        b.y += ny * push * (b.inv / total);
      }
    }
  }

  /** Balls roll on beam segments, so bridges and ramps really carry them. */
  solveBeams() {
    for (const p of this.points) {
      if (p.dead || p.kind === 'point') continue;
      for (const l of this.links) {
        if (l.broken || l.kind === 'rope' || l.lane === false) continue;
        // Skip links the ball itself belongs to (its own box).
        if (l.a === p || l.b === p) continue;
        this.collideSegment(p, l.a.x, l.a.y, l.b.x, l.b.y);
      }
    }
  }

  checkBreaks() {
    for (const l of this.links) {
      if (l.broken) continue;
      const dx = l.b.x - l.a.x;
      const dy = l.b.y - l.a.y;
      const dist = Math.hypot(dx, dy);
      const strain = Math.abs(dist - l.rest) / l.rest;
      if (strain > l.breakAt) {
        l.broken = true;
        this.events.push({
          type: 'break',
          x: (l.a.x + l.b.x) / 2,
          y: (l.a.y + l.b.y) / 2,
          mat: l.mat,
        });
      }
    }
  }
}
