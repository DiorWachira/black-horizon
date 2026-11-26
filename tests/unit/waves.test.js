import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packWaves, heightAt, gerstnerAt, maxCrestToTrough, makeVortex, vortexPull, normalAt, WAVE_COUNT } from '../../js/core/waves.js';

test('steepness never folds crests into loops (Σ Q k A ≤ 0.95)', () => {
  for (const amp of [0.3, 0.62, 1, 1.5, 2.05, 3]) {
    for (const choppy of [0, 0.5, 1]) {
      const p = packWaves(0.7, amp, choppy);
      let s = 0;
      for (let i = 0; i < WAVE_COUNT; i++) s += p.Q[i] * p.k[i] * p.A[i];
      assert.ok(s <= 0.951, `amp ${amp} choppy ${choppy}: ${s}`);
    }
  }
});

test('hurricane swells reach about six metres crest to trough; noon stays gentle', () => {
  const noon = maxCrestToTrough(packWaves(0, 0.62, 0.25));
  const storm = maxCrestToTrough(packWaves(0, 2.05, 1));
  // The two long ocean swells add height but almost no slope, so the theoretical stacked maximum is ~2.2 m.
  assert.ok(noon < 2.5, `noon ${noon}`);
  // Storms grow the long swells most; every peak stacking at once would be ~9 m.
  assert.ok(storm > 5.5 && storm < 10, `storm ${storm}`);
});

test('heightAt inverts horizontal Gerstner displacement', () => {
  const p = packWaves(1.1, 1.6, 0.9);
  const t = 12.3;
  const g = { x: 0, y: 0, z: 0 };
  for (const [x0, z0] of [[0, 0], [13.2, -40], [-77, 5.5], [210, 330]]) {
    gerstnerAt(p, x0, z0, t, g);
    const h = heightAt(p, x0 + g.x, z0 + g.z, t);
    assert.ok(Math.abs(h - g.y) < 0.03, `at ${x0},${z0}: ${h} vs ${g.y}`);
  }
});

test('the surface moves over time and stays finite', () => {
  const p = packWaves(0, 1, 0.5);
  const a = heightAt(p, 5, 5, 0), b = heightAt(p, 5, 5, 1.7);
  assert.notEqual(a, b);
  for (let t = 0; t < 100; t += 3.3) assert.ok(Number.isFinite(heightAt(p, t * 7, -t * 3, t)));
});

test('normals point up and are unit length', () => {
  const p = packWaves(0, 2, 1);
  const n = { x: 0, y: 0, z: 0 };
  normalAt(p, 10, 20, 4, null, n);
  assert.ok(n.y > 0.4);
  assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6);
});

test('maelstrom sinks a funnel and pulls ships inward and around', () => {
  const p = packWaves(0, 0.01, 0);
  const v = makeVortex();
  v.strength = 1; v.depth = 18;
  assert.ok(heightAt(p, 0, 0, 0, v) < -15);
  assert.ok(Math.abs(heightAt(p, 2000, 0, 0, v)) < 0.1);
  const f = { x: 0, z: 0 };
  vortexPull(v, 200, 0, f);
  assert.ok(f.x < 0, 'inward');
  assert.ok(Math.abs(f.z) > Math.abs(f.x), 'swirl dominates');
});
