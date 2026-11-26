import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectionRadius, inSearchlight, beamTo, decide, rudderToward, leadPoint } from '../../js/core/ai.js';
import { fabrik, taperedLengths } from '../../js/core/ik.js';
import { Cloth } from '../../js/core/cloth.js';
import { WEATHER, blendWeather, cycleAt, sunVector } from '../../js/core/weather.js';
import { gauntletWave, makeBounty, GHOST_CAPTAINS, SHIP_CLASSES, arenaRadius } from '../../js/core/modes.js';
import { makeRng } from '../../js/core/rng.js';
import { stepSailing, wrapAngle } from '../../js/core/sailing.js';

test('dousing lanterns at night shrinks detection sharply', () => {
  const lit = detectionRadius({ night: true, lanternsOn: true });
  const dark = detectionRadius({ night: true, lanternsOn: false });
  assert.ok(dark < lit * 0.5);
  assert.ok(detectionRadius({ night: true, lanternsOn: false, fog: 1 }) < dark);
});

test('searchlight cone membership', () => {
  assert.equal(inSearchlight(0, 0, 0, 0.2, 300, 0, 200), true);
  assert.equal(inSearchlight(0, 0, 0, 0.2, 300, 200, 0), false);
  assert.equal(inSearchlight(0, 0, 0, 0.2, 100, 0, 200), false);
});

test('beamTo: a target on the right is starboard', () => {
  // Heading +z; starboard is −x.
  assert.equal(beamTo(0, 0, 0, -50, 0).side, 1);
  assert.equal(beamTo(0, 0, 0, 50, 0).side, -1);
  assert.ok(beamTo(0, 0, 0, -50, 0).err < 1e-6);
});

test('captains close distance, then hold the target abeam and fire', () => {
  const far = decide({ x: 0, z: 0, heading: 0, hull: 100, hullMax: 100, prefRange: 100, maxRange: 200 }, { x: 0, z: 600 });
  assert.equal(far.mode, 'close');
  assert.ok(Math.abs(wrapAngle(far.heading - 0)) < 0.01);
  const near = decide({ x: 0, z: 0, heading: Math.PI / 2, hull: 100, hullMax: 100, prefRange: 100, maxRange: 200 }, { x: 0, z: 100 });
  assert.equal(near.mode, 'broadside');
  assert.notEqual(near.fireSide, 0);
});

test('a wounded timid captain flees', () => {
  const d = decide({ x: 0, z: 0, heading: 0, hull: 10, hullMax: 100, courage: 0.2 }, { x: 0, z: 100 });
  assert.equal(d.mode, 'flee');
});

test('a ship steered by rudderToward converges on the desired heading', () => {
  const s = { heading: 0, speed: 8, rudder: 0, trim: 0.5 };
  const env = { windAngle: Math.PI / 2, windSpeed: 10, maxSpeed: 14 };
  const want = -1.2;
  for (let i = 0; i < 60 * 20; i++) { s.rudder = rudderToward(s.heading, want); stepSailing(s, env, 1 / 60); }
  assert.ok(Math.abs(wrapAngle(s.heading - want)) < 0.08, `heading ${s.heading}`);
});

test('leadPoint aims ahead of a crossing target', () => {
  const p = leadPoint(0, 0, 100, 0, 0, 10, 70);
  assert.ok(p.z > 10);
});

test('FABRIK reaches a reachable target and keeps segment lengths', () => {
  const n = 12;
  const lens = taperedLengths(n, 30);
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pts[i * 3 + 1] = i * 2.5;
  const err = fabrik(pts, lens, 0, 0, 0, 12, 18, 6, 20);
  assert.ok(err < 0.05, `err ${err}`);
  for (let i = 0; i < n - 1; i++) {
    const d = Math.hypot(pts[(i + 1) * 3] - pts[i * 3], pts[(i + 1) * 3 + 1] - pts[i * 3 + 1], pts[(i + 1) * 3 + 2] - pts[i * 3 + 2]);
    assert.ok(Math.abs(d - lens[i]) < 0.02);
  }
  assert.equal(pts[0], 0);
});

test('FABRIK stretches toward an unreachable target', () => {
  const lens = taperedLengths(6, 10);
  const pts = new Float32Array(18);
  const err = fabrik(pts, lens, 0, 0, 0, 0, 100, 0);
  assert.ok(err > 80);
  assert.ok(Math.abs(pts[16] - 10) < 1e-3);
});

test('sails billow with the wind into them and stay finite', () => {
  const c = new Cloth(8, 6, 10, 8, (i, j) => j === 0);
  for (let i = 0; i < 240; i++) c.step(1 / 60, 0, 9, 1, i / 60);
  assert.ok(c.fullness() > 0.2, `fullness ${c.fullness()}`);
  for (const v of c.pos) assert.ok(Number.isFinite(v));
  c.rip(0, -4, 3);
  assert.ok(c.damage() > 0);
  c.mend();
  assert.equal(c.damage(), 0);
});

test('weather blends smoothly and the cycle walks the day', () => {
  const m = blendWeather(WEATHER[0], WEATHER[3], 0.5);
  assert.ok(m.waveAmp > WEATHER[0].waveAmp && m.waveAmp < WEATHER[3].waveAmp);
  assert.equal(m.fog.length, 3);
  assert.equal(cycleAt(0).a, 'noon');
  assert.equal(cycleAt(150).u > 0, true);
  const s = sunVector(90, 0);
  assert.ok(Math.abs(s.y - 1) < 1e-9);
});

test('gauntlet waves escalate', () => {
  const a = gauntletWave(1), b = gauntletWave(8);
  assert.ok(b.raiders > a.raiders && b.storm > a.storm);
  assert.ok(gauntletWave(4).ghosts >= 1);
});

test('five ghost captains, the last in the maelstrom', () => {
  assert.equal(GHOST_CAPTAINS.length, 5);
  assert.ok(GHOST_CAPTAINS[4].maelstrom);
  for (let i = 1; i < 5; i++) assert.ok(GHOST_CAPTAINS[i].hull > GHOST_CAPTAINS[i - 1].hull);
  assert.ok(arenaRadius(500, 1000) >= 190);
});

test('bounties are well formed', () => {
  const rng = makeRng(9);
  for (let i = 0; i < 50; i++) {
    const b = makeBounty(rng, { relicsLeft: 3, krakenReady: true });
    assert.ok(b.title && b.detail && Number.isFinite(b.reward));
    if (b.cls) assert.ok(SHIP_CLASSES[b.cls]);
  }
});
