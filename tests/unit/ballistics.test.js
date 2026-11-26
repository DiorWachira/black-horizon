import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMMO, AMMO_ORDER, flatRange, elevationFor, predictArc, stepBall, resolveHit, kegDamage, listingFor, canBoard, broadsideSchedule, muzzleVelocity } from '../../js/core/ballistics.js';
import { makeRng } from '../../js/core/rng.js';

test('every ammo type has finite stats', () => {
  for (const id of AMMO_ORDER) {
    const a = AMMO[id];
    for (const k of ['speed', 'pellets', 'spread', 'hull', 'sails', 'crew']) assert.ok(Number.isFinite(a[k]), `${id}.${k}`);
  }
});

test('elevationFor finds the elevation that lands a shot at range', () => {
  for (const d of [60, 120, 200]) {
    const e = elevationFor(AMMO.round.speed, d);
    assert.ok(Math.abs(flatRange(AMMO.round.speed, e) - d) < 1, `d ${d}`);
  }
});

test('roundshot outranges grapeshot at max elevation', () => {
  assert.ok(flatRange(AMMO.round.speed, 0.26) > flatRange(AMMO.grape.speed, 0.26));
});

test('predictArc ends on the sea surface', () => {
  const v = muzzleVelocity(AMMO.round, 1, 0, 0.1);
  const arc = predictArc(0, 3, 0, v.x, v.y, v.z, () => 0);
  const last = arc[arc.length - 1];
  assert.equal(last.y, 0);
  assert.ok(last.x > 40);
});

test('stepBall falls under gravity', () => {
  const b = { x: 0, y: 10, z: 0, vx: 10, vy: 0, vz: 0, age: 0 };
  for (let i = 0; i < 60; i++) stepBall(b, 1 / 60);
  assert.ok(b.y < 6 && b.y > 4);
  assert.ok(b.x > 9);
});

test('chainshot shreds sails, grapeshot thins the crew, roundshot holes the hull', () => {
  const rng = makeRng(3);
  const mk = () => ({ hull: 100, hullMax: 100, sails: 100, crew: 50, crewMax: 50 });
  const r = mk(), c = mk(), g = mk();
  resolveHit(r, AMMO.round, 50, 1, rng);
  resolveHit(c, AMMO.chain, 50, 1, rng);
  resolveHit(g, AMMO.grape, 30, 1, rng);
  assert.ok(100 - r.hull > 100 - c.hull);
  assert.ok(100 - c.sails > 100 - r.sails);
  assert.ok(50 - g.crew > 50 - r.crew);
});

test('grapeshot falls off with distance; armour reduces hull damage', () => {
  const rng = () => 0.99;
  const near = { hull: 100, hullMax: 100, sails: 100, crew: 50, crewMax: 50 };
  const far = { ...near };
  resolveHit(near, AMMO.grape, 20, 1, rng);
  resolveHit(far, AMMO.grape, 120, 1, rng);
  assert.ok(near.crew < far.crew);
  const bare = { ...near, crew: 50, hull: 100 }, armoured = { ...bare, armor: 0.25 };
  resolveHit(bare, AMMO.round, 50, 1, rng);
  resolveHit(armoured, AMMO.round, 50, 1, rng);
  assert.ok(armoured.hull > bare.hull);
});

test('hit values never go negative', () => {
  const s = { hull: 1, hullMax: 100, sails: 1, crew: 1, crewMax: 50 };
  resolveHit(s, AMMO.round, 0, 3, () => 0);
  assert.ok(s.hull >= 0 && s.sails >= 0 && s.crew >= 0);
});

test('kegs hurt most at the centre and nothing outside the radius', () => {
  assert.ok(kegDamage(0) > kegDamage(6));
  assert.equal(kegDamage(50), 0);
});

test('listing starts below 45% hull', () => {
  assert.equal(listingFor(80, 100), 0);
  assert.ok(listingFor(20, 100) > 0.3);
  assert.ok(listingFor(0, 100) <= 1);
});

test('boarding opens once morale breaks', () => {
  assert.equal(canBoard({ hull: 80, hullMax: 100, crew: 40, crewMax: 50 }), false);
  assert.equal(canBoard({ hull: 80, hullMax: 100, crew: 10, crewMax: 50 }), true);
  assert.equal(canBoard({ hull: 0, hullMax: 100, crew: 1, crewMax: 50 }), false);
});

test('broadsides ripple bow to stern at 45 ms', () => {
  assert.deepEqual(broadsideSchedule(4), [0, 45, 90, 135]);
});
