// TumbleYard screenshot scenes: one job — stage a dense, real frame of the
// game for the camera. Each scene resets the world from a fixed seed, builds
// with the same tools a player has, then plays the real physics forward a
// fixed number of steps, so the frame is what a short game really looks like
// and the same seed always gives the same frame.
import { WORLD } from './world.js';
import { getChallenge } from './levels.js';

const STEP = 1 / 60;

function runFor(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) world.update(STEP);
}

/** Stage `name` into `world` and return the camera rect and HUD caption. */
export function stageScene(name, world) {
  if (name === 'bridge') {
    world.reset('scene-bridge');
    world.setChallenge(getChallenge('bridge'));
    world.challenge.setup(world);
    world.buildBridge('wood');
    // The truck starts on the deck itself, mid-span, and drives across.
    const car = world.spawnCar(1000, WORLD.groundY, 1);
    car.data.throttle = 1;
    runFor(world, 2.8);
    world.addScore(40, 1020, 760, 'BRIDGE');
    return {
      cam: [640, 480, 1560, 980],
      caption: 'Bridge the Gap — the truck is crossing on a player-built truss',
    };
  }

  if (name === 'collapse') {
    world.reset('scene-collapse');
    world.setChallenge(getChallenge('demolition'));
    world.challenge.setup(world);
    world.spawnBoulder(1500, 700, 26);
    runFor(world, 1.5);
    // One modest blast at the castle's left foot: the left turrets go, the
    // right side still stands, the flag is coming down. Caught 0.55 s after
    // the blast, while debris and smoke are still in the air.
    world.explodeAt(1790, 870, 100, 16);
    runFor(world, 0.55);
    world.addScore(80, 1850, 620, 'DEMOLITION');
    return {
      cam: [1300, 380, 2380, 980],
      caption: 'Castle Demolition — the flag is coming down',
    };
  }

  if (name === 'vehicle') {
    world.reset('scene-vehicle');
    world.setChallenge(getChallenge('rocket'));
    world.challenge.setup(world);
    world.buildRamp(1240, WORLD.groundY);
    world.buildBridge('wood');
    world.addBeam(880, 810, 1020, 900, 'steel');
    world.addBeam(1160, 810, 1020, 900, 'steel');
    const car = world.spawnCar(1000, WORLD.groundY, 1);
    car.data.throttle = 1;
    const rocket = world.props.find((p) => p.kind === 'rocket');
    // Hard burn to climb past the cloud line, then a hover with flame on.
    if (rocket) rocket.data.thrust = 0.42;
    world.spawnBalloon(700, 650);
    world.spawnBalloon(1600, 630);
    world.spawnCrate(1500, 820);
    world.spawnCrate(1560, 820);
    world.spawnBall(1100, 700, 18);
    runFor(world, 3.8);
    if (rocket) rocket.data.thrust = 0.278;
    runFor(world, 0.8);
    world.addScore(40, 420, 500, 'LIFTOFF');
    return {
      cam: [150, 100, 1750, 980],
      caption: 'Rocket Launch — thrust, balloons and a truck off the ramp',
    };
  }

  // Default: the full sandbox yard, everything at once.
  world.reset('scene-sandbox');
  world.setChallenge(getChallenge('sandbox'));
  world.challenge.setup(world);
  world.buildBridge('wood');
  world.buildTower(300, 6);
  world.buildCastle(2050);
  world.spawnCrane(1500, WORLD.groundY);
  const car = world.spawnCar(560, WORLD.groundY, 1);
  car.data.throttle = 1;
  const rocket = world.spawnRocket(420, WORLD.groundY - 60);
  rocket.data.thrust = 0.42;
  world.spawnBalloon(900, 750);
  world.spawnBalloon(1900, 720);
  // Crate and TNT sit off the truck's driving lane (it crosses the bridge
  // from x=560); boxes block wheels, so they live by the tower and castle.
  world.spawnTNT(2100, 860);
  world.spawnCrate(250, 820);
  world.spawnBoulder(1750, 820, 26);
  runFor(world, 1.6);
  rocket.data.thrust = 0.278;
  runFor(world, 4.9);
  world.addScore(65, 1020, 700, 'SANDBOX');
  return {
    cam: [0, 350, 2400, 980],
    caption: 'Free Sandbox — bridge, tower, castle, crane, rocket and truck',
  };
}

export const SCENE_NAMES = ['bridge', 'collapse', 'vehicle', 'sandbox'];
