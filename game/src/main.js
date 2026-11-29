// TumbleYard boot: one job — wire the world, renderer, input and HUD
// together and run the loop. In ?scene= mode it stages one scripted scene,
// renders a single deterministic frame and stops, for screenshots.
import { World } from './world.js';
import { Renderer } from './render.js';
import { Input, TOOLS } from './input.js';
import { Sfx } from './audio.js';
import { getChallenge, CHALLENGES } from './levels.js';
import { stageScene } from './scenes.js';

const STEP = 1 / 60;
const params = new URLSearchParams(window.location.search);
const sceneName = params.get('scene');
const challengeParam = params.get('challenge') ?? 'sandbox';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const sfx = new Sfx();
const world = new World('tumbleyard');

let paused = false;
let driveHeld = false;
let launchHeld = false;
let lastHud = '';

const $ = (id) => document.getElementById(id);

function applyChallenge(id, keepWorld = false) {
  const ch = getChallenge(id);
  if (!keepWorld) {
    world.reset('tumbleyard');
    world.budget = ch.budget;
  }
  world.setChallenge(ch);
  ch.setup(world);
  $('challenge-name').textContent = ch.name;
  $('challenge-brief').textContent = ch.brief;
  $('budget').textContent = `$${world.budget - world.spent} left`;
  renderGoals();
  renderer.fit(0, 300, 2100, 980);
}

function renderGoals() {
  const list = $('goals');
  list.innerHTML = '';
  for (const g of world.goalStates) {
    const li = document.createElement('li');
    li.className = g.done ? 'done' : '';
    li.textContent = `${g.done ? '✓' : '○'} ${g.text}  (+${g.points})`;
    list.appendChild(li);
  }
}

function buildToolbar() {
  const bar = $('toolbar');
  bar.innerHTML = '';
  for (const t of TOOLS) {
    const b = document.createElement('button');
    b.className = 'tool';
    b.dataset.tool = t.id;
    b.innerHTML = `<span class="tkey">${t.key.toUpperCase()}</span><span class="tlabel">${t.label}</span>${t.cost ? `<span class="tcost">$${t.cost}</span>` : ''}`;
    b.addEventListener('click', () => input.setTool(t.id));
    bar.appendChild(b);
  }
}

function refreshHud() {
  const goalsDone = world.goalStates.filter((g) => g.done).length;
  const hud = [
    world.score, world.spent, world.budget, goalsDone,
    world.goalStates.length, world.stars, paused ? '1' : '0',
    world.message, Math.round(world.time),
  ].join('|');
  if (hud === lastHud) return;
  lastHud = hud;
  $('score').textContent = `${world.score} pts`;
  $('budget').textContent = `$${Math.max(0, world.budget - world.spent)} left`;
  $('stars').textContent = '★'.repeat(world.stars) + '☆'.repeat(Math.max(0, 3 - world.stars));
  $('message').textContent = world.message;
  renderGoals();
}

const input = new Input(canvas, {
  world,
  renderer,
  sfx,
  onTool: (t) => {
    document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t.id));
  },
  onSpend: () => refreshHud(),
  onPause: () => { paused = !paused; $('pause-btn').textContent = paused ? '▶ Resume' : '❚❚ Pause'; },
  onReset: () => applyChallenge(world.challenge.id),
});

function resize() {
  const wrap = document.getElementById('stage');
  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  renderer.resize(w, h);
}

window.addEventListener('resize', resize);

// Challenge picker.
const picker = $('challenge-pick');
for (const ch of CHALLENGES) {
  const opt = document.createElement('option');
  opt.value = ch.id;
  opt.textContent = ch.name;
  picker.appendChild(opt);
}
picker.value = sceneName ? 'sandbox' : challengeParam;
picker.addEventListener('change', () => applyChallenge(picker.value));

$('pause-btn').addEventListener('click', () => {
  paused = !paused;
  $('pause-btn').textContent = paused ? '▶ Resume' : '❚❚ Pause';
});
$('reset-btn').addEventListener('click', () => applyChallenge(world.challenge.id));
$('sound-btn').addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  $('sound-btn').textContent = sfx.muted ? 'Sound: off' : 'Sound: on';
});
const driveBtn = $('drive-btn');
const launchBtn = $('launch-btn');
const hold = (btn, on, off) => {
  btn.addEventListener('pointerdown', (ev) => { ev.preventDefault(); on(); });
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
};
hold(driveBtn, () => { driveHeld = true; }, () => { driveHeld = false; });
hold(launchBtn, () => { launchHeld = true; }, () => { launchHeld = false; });

function driveCars() {
  for (const prop of world.props) {
    if (prop.kind === 'car') prop.data.throttle = driveHeld ? 1 : (prop.data.auto ? 1 : 0);
    if (prop.kind === 'rocket') prop.data.thrust = launchHeld ? 1.6 : 0;
  }
}

// ---- scene mode: one deterministic frame, then stop ----
if (sceneName) {
  document.body.classList.add('scene');
  const staged = stageScene(sceneName, world);
  picker.value = world.challenge.id;
  $('challenge-name').textContent = world.challenge.name;
  $('challenge-brief').textContent = staged.caption;
  $('caption').textContent = staged.caption;
  buildToolbar();
  input.setTool('beam-wood');
  resize();
  renderer.fit(...staged.cam);
  renderer.draw(world, null, {});
  refreshHud();
  renderGoals();
  window.__world = world;
  window.__shotReady = true;
  document.title = `TumbleYard — ${sceneName} — READY`;
} else {
  // ---- normal play ----
  buildToolbar();
  input.setTool('beam-wood');
  applyChallenge(challengeParam);
  resize();
  let last = performance.now();
  let acc = 0;
  let lastBreaks = 0;
  let lastCoins = 0;
  let lastExplosions = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (!paused) {
      driveCars();
      acc += dt;
      while (acc >= STEP) {
        world.update(STEP);
        acc -= STEP;
      }
      if (world.breaks > lastBreaks) { sfx.play('break'); lastBreaks = world.breaks; }
      if (world.coinsGot > lastCoins) { sfx.play('coin'); lastCoins = world.coinsGot; }
      if (world.explosions > lastExplosions) { sfx.play('boom'); lastExplosions = world.explosions; }
      const done = world.goalStates.filter((g) => g.done).length;
      if (done > (frame.done ?? 0)) sfx.play('goal');
      frame.done = done;
    }
    renderer.draw(world, input.preview, {});
    refreshHud();
  }
  requestAnimationFrame(frame);
}
