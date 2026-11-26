import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trueWindAngle, polar, pointOfSail, targetSpeed, stepSailing, wrapAngle, trimTurnFactor } from '../../js/core/sailing.js';

const D = Math.PI / 180;

test('wrapAngle keeps angles in (−π, π]', () => {
  for (const a of [0, 7, -7, 3 * Math.PI, -3 * Math.PI, 100]) {
    const w = wrapAngle(a);
    assert.ok(w > -Math.PI - 1e-9 && w <= Math.PI + 1e-9);
    assert.ok(Math.abs(Math.sin(w) - Math.sin(a)) < 1e-9);
  }
});

test('true wind angle: heading into the wind is 0, running is π', () => {
  const wind = 0; // blowing toward +z, so it comes from −z (heading π)
  assert.ok(trueWindAngle(Math.PI, wind) < 1e-9);
  assert.ok(Math.abs(trueWindAngle(0, wind) - Math.PI) < 1e-9);
  assert.ok(Math.abs(trueWindAngle(Math.PI / 2, wind) - Math.PI / 2) < 1e-9);
});

test('polar: a narrow in-irons wedge, best on a broad reach, tacking at 30° works', () => {
  assert.equal(polar(10 * D), 0);
  assert.equal(polar(17 * D), 0);
  assert.ok(polar(30 * D) > 0.45, 'close-hauled at 30° makes real way');
  assert.ok(polar(45 * D) > 0.4);
  assert.ok(polar(125 * D) >= polar(90 * D));
  assert.ok(polar(125 * D) > polar(180 * D));
});

test('points of sail are named for the wind rose', () => {
  assert.equal(pointOfSail(10 * D), 'In irons');
  assert.equal(pointOfSail(45 * D), 'Close-hauled');
  assert.equal(pointOfSail(90 * D), 'Beam reach');
  assert.equal(pointOfSail(135 * D), 'Broad reach');
  assert.equal(pointOfSail(175 * D), 'Running');
});

test('in irons the ship is pushed astern; furled sails make no way', () => {
  const base = { windAngle: 0, windSpeed: 10, maxSpeed: 14 };
  assert.ok(targetSpeed({ ...base, heading: Math.PI, trim: 1 }) < 0);
  assert.equal(targetSpeed({ ...base, heading: 0, trim: 0 }), 0);
  const full = targetSpeed({ ...base, heading: 0.6, trim: 1 });
  const half = targetSpeed({ ...base, heading: 0.6, trim: 0.5 });
  assert.ok(full > half && half > 0);
});

test('torn sails and flooding slow the ship', () => {
  const base = { heading: 0.5, windAngle: 0, windSpeed: 10, trim: 1, maxSpeed: 14 };
  const v = targetSpeed(base);
  assert.ok(targetSpeed({ ...base, sailHealth: 0.2 }) < v * 0.6);
  assert.ok(targetSpeed({ ...base, listing: 1 }) < v * 0.6);
});

test('half sail turns tightest', () => {
  assert.ok(trimTurnFactor(0.5) > trimTurnFactor(1));
  assert.ok(trimTurnFactor(0.5) > trimTurnFactor(0));
});

test('stepSailing accelerates toward target and turns to starboard with positive rudder', () => {
  const s = { heading: 0.3, speed: 0, rudder: 0, trim: 1 };
  const env = { windAngle: 0, windSpeed: 10, maxSpeed: 14 };
  for (let i = 0; i < 600; i++) stepSailing(s, env, 1 / 60);
  assert.ok(s.speed > 5, `speed ${s.speed}`);
  const h0 = s.heading;
  s.rudder = 1;
  for (let i = 0; i < 60; i++) stepSailing(s, env, 1 / 60);
  assert.ok(s.heading < h0, 'starboard turn lowers heading');
  assert.ok(Number.isFinite(s.speed) && Number.isFinite(s.heading));
});
