// TumbleYard renderer: one job — draw the whole yard on a canvas, dense and
// readable at a glance. Sky, hills, terrain, materials with texture, props,
// particles and goal markers. No game logic lives here.
import { WORLD } from './world.js';

const MAT_COLORS = {
  wood: { edge: '#6e4519', fill: '#a9743a', line: '#d9a55f' },
  steel: { edge: '#4c5f70', fill: '#7d93a8', line: '#c3d2de' },
  rope: { edge: '#8a6d3b', fill: '#c9a86a', line: '#e8d5a0' },
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { cx: 800, cy: 640, scale: 0.72 };
    this.clouds = [];
    for (let i = 0; i < 9; i += 1) {
      this.clouds.push({
        x: -400 + i * 340 + ((i * 137) % 180),
        y: 90 + ((i * 89) % 160),
        s: 0.7 + ((i * 53) % 60) / 100,
      });
    }
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
  }

  toScreen(x, y) {
    const { cx, cy, scale } = this.cam;
    return [(x - cx) * scale + this.canvas.width / 2, (y - cy) * scale + this.canvas.height / 2];
  }

  /** Fit the camera on a world rect, keeping the toolbar legible. */
  fit(x0, y0, x1, y1) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = Math.min(w / (x1 - x0), h / (y1 - y0));
    this.cam.scale = Math.max(0.4, Math.min(1.1, scale));
    this.cam.cx = (x0 + x1) / 2;
    this.cam.cy = (y0 + y1) / 2;
  }

  draw(world, preview, ui) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { scale } = this.cam;

    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7ec3ee');
    sky.addColorStop(0.55, '#bfe3f7');
    sky.addColorStop(1, '#ffe9b8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Sun.
    const [sunX, sunY] = this.toScreen(2300, 130);
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(sunX, sunY, 46 * scale + 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,0.25)';
    ctx.beginPath(); ctx.arc(sunX, sunY, 80 * scale + 20, 0, Math.PI * 2); ctx.fill();

    // Clouds (parallax: they sit in world space, far away).
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const c of this.clouds) {
      const [x, y] = this.toScreen(c.x, c.y);
      const s = c.s * scale + 0.4;
      ctx.beginPath();
      ctx.ellipse(x, y, 52 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * s, y + 6 * s, 38 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 36 * s, y + 7 * s, 34 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant hills.
    ctx.fillStyle = '#8fc47e';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = -100; x <= W + 100; x += 40) {
      const wx = this.cam.cx + (x - W / 2) / scale;
      const wy = 830 - Math.sin(wx * 0.0016) * 90 - Math.sin(wx * 0.0007 + 2) * 60;
      const [, sy] = this.toScreen(0, wy);
      ctx.lineTo(x, sy);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    this.drawGround(world);
    this.drawMarkers(world, ui);
    this.drawLinks(world);
    this.drawProps(world);
    this.drawParticles(world);
    this.drawFloaters(world);
    if (preview) this.drawPreview(preview);
  }

  drawGround(world) {
    const ctx = this.ctx;
    const e = world.engine;
    for (const g of e.ground) {
      const [x1, y1] = this.toScreen(g.x1, g.y1);
      const [x2, y2] = this.toScreen(g.x2, g.y2);
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 2) continue;
      ctx.lineCap = 'round';
      // Dirt body below the surface line.
      ctx.strokeStyle = g.mat === 'stone' ? '#8d8d94' : '#7a5230';
      ctx.lineWidth = Math.max(2, 26 * this.cam.scale);
      ctx.beginPath(); ctx.moveTo(x1, y1 + 12 * this.cam.scale); ctx.lineTo(x2, y2 + 12 * this.cam.scale); ctx.stroke();
      // Grass / top surface.
      ctx.strokeStyle = g.mat === 'stone' ? '#b9b9c0' : g.mat === 'dirt' ? '#a9743a' : '#58a34c';
      ctx.lineWidth = Math.max(2, 8 * this.cam.scale);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (g.mat === 'grass') {
        ctx.strokeStyle = '#3f7d38';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let t = 0; t < 1; t += 0.08) {
          const gx = x1 + (x2 - x1) * t;
          const gy = y1 + (y2 - y1) * t;
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + 3, gy - 7);
        }
        ctx.stroke();
      }
    }
    // Chasm warning stripes at both lips.
    for (const lip of [WORLD.chasmStart, WORLD.chasmEnd]) {
      const [x, y] = this.toScreen(lip, WORLD.groundY);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(-14, -26, 28, 10);
      ctx.fillStyle = '#222';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GAP', 0, -30);
      ctx.restore();
    }
  }

  drawMarkers(world, ui) {
    const ctx = this.ctx;
    const ch = world.challenge;
    if (!ch) return;
    ctx.save();
    ctx.textAlign = 'center';
    if (ch.id === 'tower') {
      const [x, y] = this.toScreen(300, 300);
      ctx.strokeStyle = '#e2543e';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.canvas.width, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e2543e';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('▲ REACH THIS LINE — BUILD A TOWER ▲', x, y - 10);
    } else if (ch.id === 'rocket') {
      const [x, y] = this.toScreen(400, 200);
      ctx.strokeStyle = '#7a5fd0';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.canvas.width, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#7a5fd0';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('CLOUD LINE — LAUNCH THE ROCKET PAST HERE', x, y - 10);
    } else if (ch.id === 'bridge') {
      const [x, y] = this.toScreen(1300, WORLD.groundY - 130);
      ctx.fillStyle = '#1d7a34';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('DRIVE THE TRUCK ACROSS — FINISH →', x, y);
      const [fx, fy] = this.toScreen(1420, WORLD.groundY);
      ctx.fillStyle = '#1d7a34';
      ctx.fillRect(fx - 4, fy - 120, 8, 120);
      ctx.fillStyle = '#fff';
      ctx.fillRect(fx + 4, fy - 120, 60, 34);
      ctx.fillStyle = '#222';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('FINISH', fx + 8, fy - 98);
      ctx.textAlign = 'center';
    }
    ctx.restore();
  }

  drawLinks(world) {
    const ctx = this.ctx;
    const e = world.engine;
    for (const l of e.links) {
      if (l.broken) continue;
      const [x1, y1] = this.toScreen(l.a.x, l.a.y);
      const [x2, y2] = this.toScreen(l.b.x, l.b.y);
      const c = MAT_COLORS[l.mat] ?? MAT_COLORS.wood;
      ctx.lineCap = 'round';
      if (l.kind === 'rope') {
        ctx.strokeStyle = c.fill;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else if (l.kind === 'spring') {
        ctx.strokeStyle = c.fill;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else {
        const w = l.mat === 'steel' ? 6 : 8;
        ctx.strokeStyle = c.edge;
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = c.fill;
        ctx.lineWidth = w - 3;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = c.line;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }
    // Joints.
    for (const p of e.points) {
      if (p.dead || p.kind !== 'point') continue;
      const [x, y] = this.toScreen(p.x, p.y);
      ctx.fillStyle = p.pinned ? '#3a3a3a' : '#5b3a17';
      ctx.beginPath(); ctx.arc(x, y, p.pinned ? 5 : 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(x - 1, y - 1, 1.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawProps(world) {
    const ctx = this.ctx;
    const e = world.engine;
    for (const prop of world.props) {
      if (prop.dead) continue;
      if (prop.kind === 'coin') {
        const p = prop.points[0];
        if (p.dead || prop.data.taken) continue;
        const [x, y] = this.toScreen(p.x, p.y);
        const wob = Math.sin(world.time * 3 + p.id) * 0.3;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(1 - Math.abs(wob) * 0.4, 1);
        ctx.fillStyle = '#ffd94d';
        ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#b8860b';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#b8860b';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, 1);
        ctx.restore();
        continue;
      }
      if (prop.kind === 'flag') {
        const p = prop.points[0];
        const [x, y] = this.toScreen(p.x, p.y);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 64); ctx.stroke();
        const wave = Math.sin(world.time * 5) * 4;
        ctx.fillStyle = '#e2543e';
        ctx.beginPath();
        ctx.moveTo(x, y - 64);
        ctx.lineTo(x + 44, y - 52 + wave);
        ctx.lineTo(x, y - 40);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#222';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(prop.data.label, x + 6, y - 70);
        ctx.textAlign = 'center';
        continue;
      }
      if (prop.kind === 'car') this.drawCar(prop, world);
      else if (prop.kind === 'rocket') this.drawRocket(prop, world);
      else if (prop.kind === 'balloon') this.drawBalloon(prop, world);
      else if (prop.kind === 'tnt') this.drawBoxProp(prop, '#d23c2e', '#8f1d12', 'TNT');
      else if (prop.kind === 'crate' || prop.kind === 'castle' || prop.kind === 'tower') {
        this.drawBoxProp(prop, '#a9743a', '#6e4519', prop.kind === 'crate' ? '' : '');
      } else if (prop.kind === 'ball' || prop.kind === 'boulder') {
        const p = prop.points[0];
        if (p.dead) continue;
        const [x, y] = this.toScreen(p.x, p.y);
        const r = p.r * this.cam.scale;
        const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.2, x, y, r);
        if (prop.kind === 'boulder') {
          grad.addColorStop(0, '#b9b9c0');
          grad.addColorStop(1, '#6f6f77');
        } else {
          grad.addColorStop(0, '#ff8a70');
          grad.addColorStop(1, '#c93a22');
        }
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    void e;
  }

  drawBoxProp(prop, fill, edge, label) {
    const ctx = this.ctx;
    const pts = prop.points.filter((p) => !p.dead);
    if (pts.length < 4) return;
    const [x1, y1] = this.toScreen(pts[0].x, pts[0].y);
    const [x2, y2] = this.toScreen(pts[1].x, pts[1].y);
    const [x3, y3] = this.toScreen(pts[2].x, pts[2].y);
    const [x4, y4] = this.toScreen(pts[3].x, pts[3].y);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Cross planks.
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x3, y3);
    ctx.moveTo(x2, y2); ctx.lineTo(x4, y4);
    ctx.stroke();
    if (label) {
      const cx = (x1 + x2 + x3 + x4) / 4;
      const cy = (y1 + y2 + y3 + y4) / 4;
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
      ctx.textBaseline = 'alphabetic';
    }
  }

  drawCar(prop, world) {
    const ctx = this.ctx;
    const d = prop.data;
    const wheels = d.wheels.filter((p) => !p.dead);
    if (wheels.length < 2) return;
    const [w1, w2] = wheels;
    // Chassis: a 92×30 box riding 24 px above the axle line, rotated with it.
    const mx = (w1.x + w2.x) / 2;
    const my = (w1.y + w2.y) / 2;
    const ang = Math.atan2(w2.y - w1.y, w2.x - w1.x);
    const bx = mx - Math.sin(ang) * 24;
    const by = my - Math.cos(ang) * 24;
    const [sx, sy] = this.toScreen(bx, by);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    ctx.fillStyle = '#3f6d8e';
    ctx.fillRect(-46 * this.cam.scale, -15 * this.cam.scale, 92 * this.cam.scale, 30 * this.cam.scale);
    ctx.strokeStyle = '#23465e';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-46 * this.cam.scale, -15 * this.cam.scale, 92 * this.cam.scale, 30 * this.cam.scale);
    // Cab + window (front half of the body).
    ctx.fillStyle = '#bfe3f7';
    ctx.fillRect(2 * this.cam.scale, -11 * this.cam.scale, 30 * this.cam.scale, 16 * this.cam.scale);
    ctx.strokeStyle = '#23465e';
    ctx.strokeRect(2 * this.cam.scale, -11 * this.cam.scale, 30 * this.cam.scale, 16 * this.cam.scale);
    ctx.restore();
    // Wheels with spin.
    for (const w of d.wheels) {
      if (w.dead) continue;
      const [x, y] = this.toScreen(w.x, w.y);
      const r = w.r * this.cam.scale;
      d.spin = (d.spin ?? 0) + (w.x - w.px) * 0.05;
      ctx.fillStyle = '#222';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#888';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 3; k += 1) {
        const a = d.spin + (k * Math.PI * 2) / 3;
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      }
      ctx.stroke();
    }
    void world;
  }

  drawRocket(prop, world) {
    const ctx = this.ctx;
    const pts = prop.points.filter((p) => !p.dead);
    if (pts.length < 4) return;
    const body = pts.slice(0, 4).map((p) => this.toScreen(p.x, p.y));
    ctx.fillStyle = '#f2f2f2';
    ctx.beginPath();
    ctx.moveTo(body[0][0], body[0][1]);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(body[i][0], body[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c0392b';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Nose cone.
    const nose = this.toScreen(pts[4].x, pts[4].y);
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(body[0][0], body[0][1]);
    ctx.lineTo(nose[0], nose[1]);
    ctx.lineTo(body[1][0], body[1][1]);
    ctx.closePath(); ctx.fill();
    // Window.
    const cx = (body[0][0] + body[1][0] + body[2][0] + body[3][0]) / 4;
    const cy = (body[0][1] + body[1][1] + body[2][1] + body[3][1]) / 4;
    ctx.fillStyle = '#7ec3ee';
    ctx.beginPath(); ctx.arc(cx, cy - 8, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#23465e';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Flame.
    if (prop.data.thrust > 0) {
      const flame = 26 + Math.sin(world.time * 40) * 8;
      ctx.fillStyle = '#ff9933';
      ctx.beginPath();
      ctx.moveTo(body[2][0], body[2][1]);
      ctx.lineTo((body[2][0] + body[3][0]) / 2, body[2][1] + flame + 18);
      ctx.lineTo(body[3][0], body[3][1]);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffdd55';
      ctx.beginPath();
      ctx.moveTo(body[2][0] + 4, body[2][1]);
      ctx.lineTo((body[2][0] + body[3][0]) / 2, body[2][1] + flame * 0.6 + 8);
      ctx.lineTo(body[3][0] - 4, body[3][1]);
      ctx.closePath(); ctx.fill();
    }
  }

  drawBalloon(prop) {
    const ctx = this.ctx;
    const p = prop.points[0];
    if (p.dead) return;
    const [x, y] = this.toScreen(p.x, p.y);
    const r = p.r * this.cam.scale;
    const colors = ['#e2543e', '#f5c518', '#3f8e5a', '#7a5fd0', '#e26a9b'];
    ctx.fillStyle = colors[p.id % colors.length];
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    // String down.
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y + r); ctx.lineTo(x, y + r + 26); ctx.stroke();
  }

  drawParticles(world) {
    const ctx = this.ctx;
    for (const pt of world.particles) {
      const [x, y] = this.toScreen(pt.x, pt.y);
      const a = 1 - pt.life / pt.max;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(x, y, Math.max(1, pt.size * this.cam.scale * a + 0.5), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFloaters(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 17px sans-serif';
    for (const f of world.floaters) {
      const [x, y] = this.toScreen(f.x, f.y - f.life * 46);
      ctx.globalAlpha = 1 - f.life / f.max;
      ctx.fillStyle = '#1d7a34';
      ctx.fillText(f.text, x, y);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawPreview(preview) {
    const ctx = this.ctx;
    if (preview.kind === 'beam' && preview.x1 !== undefined) {
      const [x1, y1] = this.toScreen(preview.x1, preview.y1);
      const [x2, y2] = this.toScreen(preview.x2, preview.y2);
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = preview.valid ? '#1d7a34' : '#c0392b';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = preview.valid ? '#1d7a34' : '#c0392b';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(preview.label ?? '', x2 + 10, y2 - 8);
      ctx.restore();
    } else if (preview.kind === 'spawn') {
      const [x, y] = this.toScreen(preview.x, preview.y);
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = '#1d7a34';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(x, y, (preview.r ?? 24) * this.cam.scale, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}
