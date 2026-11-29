// TumbleYard world: terrain, props, vehicles, particles and scoring, built on
// the Verlet engine. One job: own everything that exists in the yard and
// advance it one fixed step at a time.
import { Engine } from './engine.js';
import { makeRng } from './rng.js';

export const WORLD = {
  left: -600,
  right: 2600,
  groundY: 900,
  chasmStart: 880,
  chasmEnd: 1160,
  killY: 2400,
};

export const COST = {
  wood: 5, steel: 12, rope: 3, balloon: 8, wheel: 15,
  crate: 10, ball: 6, boulder: 14, tnt: 20, car: 40, rocket: 30, coin: 0,
};

const BREAK_STRAIN = { wood: 0.16, steel: 0.34, rope: 0.5 };
const LINK_STIFF = { wood: 0.95, steel: 1, rope: 0.7 };

export class World {
  constructor(seedText = 'tumbleyard') {
    this.rng = makeRng(seedText);
    this.engine = new Engine();
    this.props = [];      // {kind, points, data, dead}
    this.particles = [];  // {x,y,vx,vy,life,max,size,color,grav}
    this.floaters = [];   // floating score text {x,y,text,life}
    this.score = 0;
    this.stars = 0;
    this.spent = 0;
    this.budget = 1000;
    this.breaks = 0;
    this.explosions = 0;
    this.coinsGot = 0;
    this.time = 0;
    this.challenge = null;
    this.goalStates = [];
    this.message = '';
    this.messageAt = 0;
    this.towerHeld = false;
    this.towerTopSince = null;
    this.buildTerrain();
  }

  reset(seedText) {
    const keep = this.challenge;
    const budget = this.budget;
    this.rng = makeRng(seedText ?? 'tumbleyard');
    this.engine = new Engine();
    this.props = [];
    this.particles = [];
    this.floaters = [];
    this.score = 0;
    this.stars = 0;
    this.spent = 0;
    this.breaks = 0;
    this.explosions = 0;
    this.coinsGot = 0;
    this.time = 0;
    this.goalStates = [];
    this.challenge = keep;
    this.budget = budget;
    this.towerHeld = false;
    this.towerTopSince = null;
    this.buildTerrain();
  }

  buildTerrain() {
    const e = this.engine;
    const g = WORLD.groundY;
    // Left plateau, the chasm, then the right plateau with a hill.
    e.addGround(-600, g, 880, g, 'grass');
    e.addGround(1160, g, 1500, g, 'grass');
    e.addGround(1500, g, 1700, 820, 'grass');
    e.addGround(1700, 820, 1950, g, 'grass');
    e.addGround(1950, g, 2600, g, 'grass');
    // A high launch ledge on the far left and a containing wall on the right.
    e.addGround(-600, 640, -140, 640, 'stone');
    e.addGround(-600, 640, -600, g, 'stone');
    e.addGround(2600, g, 2600, 480, 'stone');
    // A gentle ramp up to the right plateau's hill, for cars.
    // (The old dirt ramp here launched trucks off a 40 px drop and tipped
    // them; the ground stays flat so the truck lands level.)
  }

  // ---- particles & floating text ----
  burst(x, y, n, colors, speed = 160, size = 5, grav = 500) {
    for (let i = 0; i < n; i += 1) {
      const a = this.rng.range(0, Math.PI * 2);
      const v = this.rng.range(speed * 0.3, speed);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.3,
        life: 0,
        max: this.rng.range(0.4, 1.1),
        size: this.rng.range(size * 0.5, size * 1.4),
        color: this.rng.pick(colors),
        grav,
      });
    }
  }

  smoke(x, y, n = 10) {
    for (let i = 0; i < n; i += 1) {
      this.particles.push({
        x: x + this.rng.range(-14, 14),
        y: y + this.rng.range(-10, 10),
        vx: this.rng.range(-20, 20),
        vy: this.rng.range(-70, -25),
        life: 0,
        max: this.rng.range(0.8, 1.8),
        size: this.rng.range(10, 22),
        color: 'rgba(200,200,200,0.55)',
        grav: -60,
      });
    }
  }

  floater(x, y, text) {
    this.floaters.push({ x, y, text, life: 0, max: 1.6 });
  }

  addScore(n, x, y, label) {
    this.score += n;
    if (x !== undefined) this.floater(x, y, `${label ? `${label} ` : ''}+${n}`);
  }

  // ---- build helpers ----
  /** Place or reuse an anchor point at (x,y), snapped to the build grid. */
  anchorAt(x, y) {
    const gx = Math.round(x / 20) * 20;
    const gy = Math.round(y / 20) * 20;
    const near = this.engine.anchorNear(gx, gy, 26);
    if (near) return near;
    return this.engine.addPoint(gx, gy, { r: 3, m: 1, mat: 'wood', tag: 'joint' });
  }

  /** A beam between two anchors. Returns its cost, or 0 when it is too short. */
  addBeam(x1, y1, x2, y2, mat = 'wood') {
    const a = this.anchorAt(x1, y1);
    const b = this.anchorAt(x2, y2);
    if (a === b) return 0;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 18) return 0;
    for (const l of this.engine.links) {
      if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) return 0;
    }
    this.engine.addLink(a, b, {
      kind: 'beam', mat,
      stiff: LINK_STIFF[mat] ?? 0.9,
      breakAt: BREAK_STRAIN[mat] ?? 0.2,
    });
    const cost = Math.max(1, Math.round(COST[mat] * (len / 80)));
    this.spent += cost;
    return cost;
  }

  addRope(x1, y1, x2, y2) {
    const a = this.anchorAt(x1, y1);
    const b = this.anchorAt(x2, y2);
    if (a === b) return 0;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 18) return 0;
    this.engine.addLink(a, b, {
      kind: 'rope', mat: 'rope', stiff: 0.7, breakAt: 0.5,
    });
    const cost = Math.max(1, Math.round(COST.rope * (len / 80)));
    this.spent += cost;
    return cost;
  }

  // ---- props ----
  registerProp(kind, points, data = {}) {
    const prop = { kind, points, data, dead: false };
    this.props.push(prop);
    return prop;
  }

  spawnCrate(x, y, size = 46) {
    const pts = this.engine.addBox(x, y, size, size, { mat: 'wood', tag: 'crate' });
    this.spent += COST.crate;
    return this.registerProp('crate', pts, { size });
  }

  spawnBall(x, y, r = 16) {
    const p = this.engine.addBall(x, y, r, { m: 1.4, mat: 'rubber', tag: 'ball' });
    this.spent += COST.ball;
    return this.registerProp('ball', [p], { r });
  }

  spawnBoulder(x, y, r = 26) {
    const p = this.engine.addBall(x, y, r, { m: 6, mat: 'stone', tag: 'boulder' });
    this.spent += COST.boulder;
    return this.registerProp('boulder', [p], { r });
  }

  spawnTNT(x, y) {
    const pts = this.engine.addBox(x, y, 34, 34, { mat: 'tnt', tag: 'tnt', breakAt: 0.5 });
    this.spent += COST.tnt;
    return this.registerProp('tnt', pts, { fuse: -1 });
  }

  spawnBalloon(x, y, lift = 1) {
    const p = this.engine.addBall(x, y, 26, { m: 0.4, mat: 'balloon', tag: 'balloon' });
    this.spent += COST.balloon;
    return this.registerProp('balloon', [p], { lift });
  }

  spawnCoin(x, y) {
    const p = this.engine.addPoint(x, y, { pinned: true, r: 12, mat: 'gold', tag: 'coin' });
    return this.registerProp('coin', [p], { taken: false });
  }

  spawnFlag(x, y, label = 'GOAL', pinned = true) {
    const p = this.engine.addPoint(x, y, { pinned, r: 4, mat: 'flag', tag: 'flag' });
    return this.registerProp('flag', [p], { label, x, y });
  }

  /** A driveable truck: two wheels joined by one stiff beam, the chassis
   * drawn from the wheel line. `y` is the ground level: the wheels rest
   * on it. Two wheels + one link cannot sag or launch the way a separate
   * chassis box on axle links does — the wheels ARE the truck. */
  spawnCar(x, y, dir = 1) {
    const w1 = this.engine.addWheel(x - 28, y - 16, 16, { m: 2, tag: 'car' });
    const w2 = this.engine.addWheel(x + 28, y - 16, 16, { m: 2, tag: 'car' });
    this.engine.addLink(w1, w2, { kind: 'beam', mat: 'steel', stiff: 1, breakAt: 0.8 });
    this.spent += COST.car;
    return this.registerProp('car', [w1, w2], {
      wheels: [w1, w2], dir, throttle: 0, crashed: false,
    });
  }

  /** A rocket: body box + nose + fins, pushed by balloons or thrust. */
  spawnRocket(x, y) {
    const body = this.engine.addBox(x, y, 34, 84, { mat: 'steel', tag: 'rocket', breakAt: 0.7 });
    const nose = this.engine.addPoint(x, y - 62, { r: 6, mat: 'steel', tag: 'rocket' });
    this.engine.addLink(body[0], nose, { kind: 'rod', mat: 'steel', stiff: 1, breakAt: 0.8 });
    this.engine.addLink(body[1], nose, { kind: 'rod', mat: 'steel', stiff: 1, breakAt: 0.8 });
    this.spent += COST.rocket;
    return this.registerProp('rocket', [...body, nose], { thrust: 0, launched: false });
  }

  /** A wrecking crane: fixed mast, jib, and a swinging boulder on a rope. */
  spawnCrane(x, y) {
    const base = this.engine.addPoint(x, y, { pinned: true, r: 6, mat: 'steel', tag: 'crane' });
    const top = this.engine.addPoint(x, y - 260, { pinned: true, r: 6, mat: 'steel', tag: 'crane' });
    const jib = this.engine.addPoint(x + 170, y - 240, { r: 5, mat: 'steel', tag: 'crane' });
    this.engine.addLink(base, top, { kind: 'rod', mat: 'steel', stiff: 1, breakAt: 1 });
    this.engine.addLink(top, jib, { kind: 'rod', mat: 'steel', stiff: 1, breakAt: 1 });
    const ball = this.engine.addBall(x + 170, y - 120, 24, { m: 7, mat: 'stone', tag: 'wrecker' });
    this.engine.addLink(jib, ball, { kind: 'rope', mat: 'rope', stiff: 0.8, breakAt: 0.9, rest: 130 });
    return this.registerProp('crane', [base, top, jib, ball], { jib, ball });
  }

  // ---- scripted structures (used by challenges and screenshot scenes) ----
  /** A truss bridge across the chasm, deck planks and diagonal braces. The
   * deck sits flush with the ground so trucks roll straight onto it, and the
   * deck links are steel: a wood deck sags and snaps under a truck. */
  buildBridge(mat = 'wood') {
    const e = this.engine;
    const y = WORLD.groundY;
    const x0 = WORLD.chasmStart - 40;
    const x1 = WORLD.chasmEnd + 40;
    const step = 50;
    const top = [];
    const deck = [];
    for (let x = x0; x <= x1; x += step) {
      top.push(e.addPoint(x, y - 90, { r: 4, mat, tag: 'bridge' }));
      deck.push(e.addPoint(x, y, { r: 4, mat: 'steel', tag: 'bridge' }));
    }
    const n = top.length;
    for (let i = 0; i < n - 1; i += 1) {
      e.addLink(top[i], top[i + 1], { kind: 'beam', mat, stiff: LINK_STIFF[mat], breakAt: BREAK_STRAIN[mat], lane: false });
      e.addLink(deck[i], deck[i + 1], { kind: 'beam', mat: 'steel', stiff: LINK_STIFF.steel, breakAt: BREAK_STRAIN.steel });
      e.addLink(top[i], deck[i], { kind: 'beam', mat, stiff: LINK_STIFF[mat], breakAt: BREAK_STRAIN[mat], lane: false });
      e.addLink(top[i], deck[i + 1], { kind: 'beam', mat, stiff: LINK_STIFF[mat] * 0.9, breakAt: BREAK_STRAIN[mat], lane: false });
      e.addLink(top[i + 1], deck[i], { kind: 'beam', mat, stiff: LINK_STIFF[mat] * 0.9, breakAt: BREAK_STRAIN[mat], lane: false });
    }
    // Pin the ends to the cliffs.
    top[0].pinned = true; top[0].inv = 0;
    deck[0].pinned = true; deck[0].inv = 0;
    top[n - 1].pinned = true; top[n - 1].inv = 0;
    deck[n - 1].pinned = true; deck[n - 1].inv = 0;
    this.spent += 60;
    return this.registerProp('bridge', [...top, ...deck], {});
  }

  /** A stacked tower of crates and beams under a height flag. Each level is
   * tied to the one below at all four corners plus diagonals, so it stands. */
  buildTower(x, levels = 6) {
    const pts = [];
    const y0 = WORLD.groundY;
    let prev = null;
    for (let i = 0; i < levels; i += 1) {
      const w = 110 - i * 8;
      const box = this.engine.addBox(x, y0 - 26 - i * 52, w, 48, { mat: i % 2 ? 'wood' : 'steel', tag: 'tower' });
      pts.push(...box);
      if (prev) {
        for (let k = 0; k < 4; k += 1) {
          this.engine.addLink(prev[k], box[k], { kind: 'beam', mat: 'wood', stiff: 0.95, breakAt: 0.3 });
        }
        this.engine.addLink(prev[0], box[1], { kind: 'beam', mat: 'wood', stiff: 0.9, breakAt: 0.3 });
        this.engine.addLink(prev[1], box[0], { kind: 'beam', mat: 'wood', stiff: 0.9, breakAt: 0.3 });
      }
      prev = box;
    }
    this.spent += 45;
    return this.registerProp('tower', pts, { baseX: x, levels });
  }

  /** A castle of crates with a flag on its highest turret. */
  buildCastle(x) {
    const pts = [];
    const y0 = WORLD.groundY;
    const spots = [
      [x - 70, y0 - 26, 60], [x, y0 - 26, 60], [x + 70, y0 - 26, 60],
      [x - 35, y0 - 82, 56], [x + 35, y0 - 82, 56],
      [x, y0 - 134, 52],
    ];
    for (const [cx, cy, s] of spots) pts.push(...this.engine.addBox(cx, cy, s, s, { mat: 'wood', tag: 'castle' }));
    // The flag is tied to the top turret, not pinned: when the castle falls,
    // the flag comes down with it.
    const topBox = pts.slice(-4);
    const flag = this.spawnFlag(x, y0 - 196, 'CASTLE', false);
    this.engine.addLink(topBox[0], flag.points[0], { kind: 'rope', mat: 'rope', stiff: 0.9, breakAt: 0.9 });
    this.engine.addLink(topBox[1], flag.points[0], { kind: 'rope', mat: 'rope', stiff: 0.9, breakAt: 0.9 });
    this.spent += 50;
    return this.registerProp('castle', pts, { flag });
  }

  /** A launch ramp of beams up the hill, for cars and rockets. */
  buildRamp(x0 = 1240, y0 = WORLD.groundY) {
    const e = this.engine;
    const pts = [];
    for (let i = 0; i < 5; i += 1) {
      pts.push(e.addPoint(x0 + i * 60, y0 - i * 26, { r: 4, mat: 'steel', tag: 'ramp' }));
    }
    for (let i = 0; i < pts.length - 1; i += 1) {
      e.addLink(pts[i], pts[i + 1], { kind: 'beam', mat: 'steel', stiff: 1, breakAt: 0.5 });
    }
    pts[0].pinned = true; pts[0].inv = 0;
    pts[pts.length - 1].pinned = true; pts[pts.length - 1].inv = 0;
    return this.registerProp('ramp', pts, {});
  }

  // ---- actions ----
  explodeAt(x, y, radius = 190, power = 26) {
    const hit = this.engine.explode(x, y, radius, power);
    this.explosions += 1;
    this.burst(x, y, 26, ['#ffdd55', '#ff9933', '#ff5522', '#888888'], 320, 7);
    this.smoke(x, y, 12);
    this.burst(x, y, 14, ['#ffcc44', '#ffffff'], 420, 4, 200);
    // Chain nearby TNT.
    for (const prop of this.props) {
      if (prop.kind !== 'tnt' || prop.dead || prop.data.fuse >= 0) continue;
      const c = this.propCentre(prop);
      if (Math.hypot(c.x - x, c.y - y) < radius + 60) prop.data.fuse = 0.25;
    }
    return hit;
  }

  propCentre(prop) {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const p of prop.points) {
      if (p.dead) continue;
      x += p.x; y += p.y; n += 1;
    }
    return n === 0 ? { x: 0, y: 0 } : { x: x / n, y: y / n };
  }

  eraseAt(x, y, radius = 30) {
    let removed = 0;
    for (const p of this.engine.points) {
      if (p.dead || p.pinned) continue;
      if (Math.hypot(p.x - x, p.y - y) < radius) {
        this.engine.removePoint(p);
        removed += 1;
      }
    }
    if (removed > 0) this.burst(x, y, 8, ['#cccccc', '#999999'], 90, 4, 300);
    return removed;
  }

  // ---- per-step advance ----
  update(dt) {
    this.time += dt;
    const e = this.engine;

    // Balloons lift, cars drive, rockets thrust.
    for (const prop of this.props) {
      if (prop.dead) continue;
      if (prop.kind === 'balloon') {
        // Lift, capped: a balloon rises at most ~90 px/s, so it stays in
        // frame and can carry a load instead of rocketing off-screen.
        const p = prop.points[0];
        if (!p.dead && (p.y - p.py) > -1.5) p.py += 0.5 * prop.data.lift;
      } else if (prop.kind === 'car') {
        const d = prop.data;
        if (d.throttle !== 0 && !d.crashed) {
          for (const w of d.wheels) {
            if (w.dead) continue;
            // Top speed: only push while the wheel is slower than the cap,
            // so the truck cruises instead of accelerating into a wheelie.
            if ((w.x - w.px) * d.dir < 3) w.px -= d.dir * d.throttle * 0.8;
          }
        }
      } else if (prop.kind === 'rocket') {
        const d = prop.data;
        if (d.thrust > 0) {
          // Thrust aims at a rise speed (px/step) proportional to thrust,
          // so a rocket climbs steadily instead of accelerating off-screen.
          const target = Math.min(d.thrust * 7, 5);
          for (const p of prop.points) {
            if (p.dead) continue;
            const vy = p.y - p.py;
            if (vy > -target) p.py += d.thrust * 0.9;
          }
          const c = this.propCentre(prop);
          if (this.rng.chance(0.7)) {
            this.particles.push({
              x: c.x + this.rng.range(-8, 8), y: c.y + 46,
              vx: this.rng.range(-30, 30), vy: this.rng.range(120, 220),
              life: 0, max: this.rng.range(0.3, 0.7), size: this.rng.range(5, 10),
              color: this.rng.pick(['#ff9933', '#ffcc44', '#ff5522']), grav: -100,
            });
          }
        }
      } else if (prop.kind === 'tnt' && prop.data.fuse >= 0) {
        prop.data.fuse -= dt;
        if (prop.data.fuse <= 0) {
          const c = this.propCentre(prop);
          prop.dead = true;
          for (const p of prop.points) this.engine.removePoint(p);
          this.explodeAt(c.x, c.y, 200, 30);
          this.addScore(15, c.x, c.y, 'BOOM');
        }
      }
    }

    e.step(dt);

    // Drain engine events into particles, sound flags and score.
    for (const ev of e.events) {
      if (ev.type === 'break') {
        this.breaks += 1;
        this.burst(ev.x, ev.y, 6, ev.mat === 'steel' ? ['#9fb4c8', '#5f7488'] : ['#b07a3f', '#8a5a28', '#d9a55f'], 120, 4);
      } else if (ev.type === 'impact' && ev.speed > 420) {
        this.burst(ev.x, ev.y, 4, ['#dddddd', '#bbbbbb'], 70, 3);
      }
    }
    e.events.length = 0;

    // Coins: a ball, wheel or car point passing close collects one.
    for (const prop of this.props) {
      if (prop.kind !== 'coin' || prop.dead || prop.data.taken) continue;
      const c = prop.points[0];
      for (const p of e.points) {
        if (p.dead || p.kind === 'point' || p.tag === 'coin') continue;
        if (Math.hypot(p.x - c.x, p.y - c.y) < 34) {
          prop.data.taken = true;
          prop.dead = true;
          this.coinsGot += 1;
          this.addScore(25, c.x, c.y, 'COIN');
          this.burst(c.x, c.y, 12, ['#ffd94d', '#fff3a0'], 140, 4, 100);
          break;
        }
      }
    }

    // Particles.
    for (const pt of this.particles) {
      pt.life += dt;
      pt.vy += pt.grav * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.max);
    for (const f of this.floaters) f.life += dt;
    this.floaters = this.floaters.filter((f) => f.life < f.max);

    // Props whose points all died are dead.
    for (const prop of this.props) {
      if (!prop.dead && prop.points.every((p) => p.dead)) prop.dead = true;
    }

    // Tower-hold tracking: the top must stay above the line for 10 seconds.
    if (this.challenge?.id === 'tower') {
      const above = this.engine.points.some((p) => !p.dead && p.x > 180 && p.x < 420 && p.y < 300);
      if (above) {
        if (this.towerTopSince === null) this.towerTopSince = this.time;
        if (this.time - this.towerTopSince >= 10) this.towerHeld = true;
      } else {
        this.towerTopSince = null;
      }
    }

    // Challenge goals.
    if (this.challenge) this.checkGoals();
  }

  setChallenge(challenge) {
    this.challenge = challenge;
    this.goalStates = challenge.goals.map((g) => ({ ...g, done: false }));
  }

  checkGoals() {
    if (!this.challenge) return;
    for (const goal of this.goalStates) {
      if (goal.done) continue;
      if (goal.test(this)) {
        goal.done = true;
        this.addScore(goal.points, undefined, undefined, 'GOAL');
        this.message = `Goal complete: ${goal.text}  (+${goal.points})`;
        this.messageAt = this.time;
        if (this.goalStates.every((g) => g.done)) {
          this.stars = Math.max(this.stars, this.challenge.stars(this));
          this.message = `Challenge complete! ${this.challenge.name} — ${this.stars}★`;
          this.messageAt = this.time;
        }
      }
    }
  }
}
