import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UPGRADES, UPGRADE_ORDER, shipStats, buyUpgrade, defaultSave, sanitizeSave, nextCost, plunderValue, COSMETICS } from '../../js/core/economy.js';

test('every tier has a cost and a name', () => {
  for (const k of UPGRADE_ORDER) assert.equal(UPGRADES[k].tiers.length, UPGRADES[k].cost.length, k);
});

test('stats improve monotonically with tiers', () => {
  const a = shipStats({ hull: 0, cannons: 0, rigging: 0, specials: 0 });
  const b = shipStats({ hull: 4, cannons: 4, rigging: 4, specials: 2 });
  assert.ok(b.hullMax > a.hullMax && b.reload < a.reload && b.maxSpeed > a.maxSpeed && b.caliber > a.caliber);
  assert.equal(b.mortar, true);
  for (const v of Object.values(a)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
});

test('buying spends gold and refuses when short or maxed', () => {
  const s = defaultSave();
  s.gold = 400;
  assert.deepEqual(buyUpgrade(s, 'hull'), { ok: true, cost: 300 });
  assert.equal(s.gold, 100);
  assert.equal(buyUpgrade(s, 'hull').reason, 'gold');
  s.gold = 1e6;
  for (let i = 0; i < 10; i++) buyUpgrade(s, 'specials');
  assert.equal(s.upgrades.specials, 2);
  assert.equal(nextCost('specials', 2), null);
  assert.equal(buyUpgrade(s, 'specials').reason, 'max');
});

test('sanitizeSave repairs garbage', () => {
  const s = sanitizeSave({ gold: 'lots', upgrades: { hull: 99, cannons: -3, rigging: NaN }, look: { stain: 'plaid', sail: 'blood' }, settings: { volume: 7 } });
  assert.equal(s.gold, 250);
  assert.equal(s.upgrades.hull, 4);
  assert.equal(s.upgrades.cannons, 0);
  assert.equal(s.upgrades.rigging, 0);
  assert.equal(s.look.stain, 'sable');
  assert.equal(s.look.sail, 'blood');
  assert.equal(s.settings.volume, 1);
  assert.deepEqual(sanitizeSave(null), defaultSave());
  assert.deepEqual(sanitizeSave('x'), defaultSave());
});

test('the brief\'s four stains and four figureheads are offered', () => {
  for (const n of ['Weathered oak', 'Charred ebony', 'Royal crimson', 'Gilded teak']) assert.ok(COSMETICS.stain.options.some((o) => o.name === n), n);
  assert.deepEqual(COSMETICS.figurehead.options.map((o) => o.name), ['Golden serpent', 'Iron kraken', 'Reaper skull', 'Royal lion']);
});

test('boarding pays double', () => {
  assert.equal(plunderValue('merchant', true, () => 0.5), 2 * plunderValue('merchant', false, () => 0.5));
});
