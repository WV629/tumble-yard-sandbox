// TumbleYard challenges: four goals beyond free play, each with a setup, a
// win test and a star rule. One job: say what "winning" means for each mode.
import { WORLD } from './world.js';

export const CHALLENGES = [
  {
    id: 'sandbox',
    name: 'Free Sandbox',
    brief: 'Build anything. No budget worries, no timer — just you and the yard.',
    budget: 1000,
    setup(world) {
      world.spawnCrate(300, 820);
      world.spawnBall(520, 820, 16);
      world.spawnBoulder(1500, 820, 26);
      world.spawnBalloon(700, 500);
      world.spawnCoin(200, 700);
      world.spawnCoin(1350, 700);
      world.spawnCoin(1750, 640);
    },
    goals: [
      { text: 'Place 10 beams', points: 20, test: (w) => w.engine.links.length >= 10 },
      { text: 'Collect a coin', points: 25, test: (w) => w.coinsGot >= 1 },
      { text: 'Blow something up', points: 30, test: (w) => w.explosions >= 1 },
      { text: 'Score 200 points', points: 40, test: (w) => w.score >= 200 },
    ],
    stars(world) {
      return world.score >= 400 ? 3 : world.score >= 200 ? 2 : 1;
    },
  },
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    brief: 'Span the chasm, then drive the truck across. Wood is cheap, steel holds — spend wisely.',
    budget: 220,
    setup(world) {
      const car = world.spawnCar(560, WORLD.groundY, 1);
      car.data.throttle = 0;
      world.spawnCoin(1020, 780);
      world.spawnCoin(1300, 780);
      world.spawnFlag(1420, WORLD.groundY, 'FINISH');
      // A few starter beams so the player sees the anchor system. They lie
      // flush with the ground so the truck rolls over them, not into them.
      world.addBeam(820, WORLD.groundY, 880, WORLD.groundY, 'wood');
      world.addBeam(1160, WORLD.groundY, 1220, WORLD.groundY, 'wood');
    },
    goals: [
      { text: 'Bridge spans the gap', points: 40, test: (w) => w.props.some((p) => p.kind === 'bridge' || w.engine.links.some((l) => l.a.x > 880 && l.a.x < 1160 && l.b.x > 880 && l.b.x < 1160)) },
      { text: 'Truck reaches the far side', points: 100, test: (w) => w.props.some((p) => p.kind === 'car' && w.propCentre(p).x > 1420) },
      { text: 'Under budget ($220)', points: 30, test: (w) => w.spent <= 220 && w.props.some((p) => p.kind === 'car' && w.propCentre(p).x > 1420) },
    ],
    stars(world) {
      return world.spent <= 160 ? 3 : world.spent <= 220 ? 2 : 1;
    },
  },
  {
    id: 'tower',
    name: 'Sky Tower',
    brief: 'Stack crates and beams up to the red line — and keep it standing for 10 seconds.',
    budget: 260,
    setup(world) {
      world.spawnCrate(200, 820);
      world.spawnCrate(420, 820);
      world.spawnBalloon(620, 480);
      world.spawnCoin(300, 560);
    },
    goals: [
      { text: 'Tower top passes the red line', points: 60, test: (w) => w.engine.points.some((p) => !p.dead && p.x > 180 && p.x < 420 && p.y < 300) },
      { text: 'Tower still standing 10s later', points: 80, test: (w) => w.towerHeld === true },
      { text: 'Use a balloon in the build', points: 25, test: (w) => w.props.some((p) => p.kind === 'balloon') && w.engine.points.some((p) => !p.dead && p.y < 300) },
    ],
    stars(world) {
      return world.spent <= 180 ? 3 : world.spent <= 260 ? 2 : 1;
    },
  },
  {
    id: 'demolition',
    name: 'Castle Demolition',
    brief: 'The castle flag must fall below the rooftops. TNT, boulders and the wrecking crane are all fair game.',
    budget: 200,
    setup(world) {
      world.buildCastle(1850);
      world.spawnCrane(1500, WORLD.groundY);
      world.spawnTNT(1650, 860);
      world.spawnBoulder(1400, 820, 26);
      world.spawnCoin(2100, 700);
    },
    goals: [
      { text: 'Flag knocked below the rooftops', points: 80, test: (w) => {
        const castle = w.props.find((p) => p.kind === 'castle');
        if (!castle) return false;
        const flag = castle.data.flag;
        return flag && flag.points[0].y > WORLD.groundY - 120;
      } },
      { text: 'At least 5 beams broken', points: 40, test: (w) => w.breaks >= 5 },
      { text: 'Finish under budget ($200)', points: 30, test: (w) => {
        const castle = w.props.find((p) => p.kind === 'castle');
        const flag = castle?.data.flag;
        return w.spent <= 200 && flag && flag.points[0].y > WORLD.groundY - 120;
      } },
    ],
    stars(world) {
      return world.spent <= 140 ? 3 : world.spent <= 200 ? 2 : 1;
    },
  },
  {
    id: 'rocket',
    name: 'Rocket Launch',
    brief: 'Build a launch tower, strap on balloons, light the rocket and clear the cloud line.',
    budget: 240,
    setup(world) {
      const rocket = world.spawnRocket(420, WORLD.groundY - 60);
      rocket.data.thrust = 0;
      world.spawnBalloon(300, 500);
      world.spawnBalloon(540, 500);
      world.spawnCoin(420, 420);
      world.spawnCrate(200, 820);
    },
    goals: [
      { text: 'Rocket lifts off the ground', points: 40, test: (w) => w.props.some((p) => p.kind === 'rocket' && w.propCentre(p).y < WORLD.groundY - 120) },
      { text: 'Rocket clears the cloud line', points: 100, test: (w) => w.props.some((p) => p.kind === 'rocket' && w.propCentre(p).y < 200) },
      { text: 'Rocket still in one piece', points: 30, test: (w) => {
        const r = w.props.find((p) => p.kind === 'rocket');
        return r && !r.dead && w.propCentre(r).y < 200 && r.points.filter((p) => !p.dead).length >= 4;
      } },
    ],
    stars(world) {
      return world.spent <= 170 ? 3 : world.spent <= 240 ? 2 : 1;
    },
  },
];

export function getChallenge(id) {
  return CHALLENGES.find((c) => c.id === id) ?? CHALLENGES[0];
}
