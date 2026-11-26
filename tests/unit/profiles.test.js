import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProfileManager, rankFor, notoriety, sanitizeStore, STORE_KEY, LEGACY_KEY, SESSION_KEY, formatPlaytime } from '../../js/data/profileManager.js';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('create, select and persist captains', () => {
  const st = memStorage(), ss = memStorage();
  const pm = new ProfileManager(st, ss);
  const r = pm.create({ captain: 'Anne Bonny', ship: 'Revenge', crest: 'sun' });
  assert.equal(r.ok, true);
  assert.equal(pm.active.captain, 'Anne Bonny');
  assert.equal(pm.active.save.look.emblem, 'sun');
  assert.equal(pm.active.save.look.flag, 'crimson');
  assert.equal(ss.getItem(SESSION_KEY), r.profile.id);
  pm.active.save.gold = 999;
  pm.saveActive(pm.active.save);
  const again = new ProfileManager(st, ss);
  assert.equal(again.list.length, 1);
  assert.equal(again.active.save.gold, 999);
  assert.equal(again.sessionCaptain().captain, 'Anne Bonny');
});

test('names are required and cleaned; the logbook has a limit', () => {
  const pm = new ProfileManager(memStorage());
  assert.equal(pm.create({ captain: '   ' }).reason, 'name');
  const r = pm.create({ captain: '<b>Calico</b> Jack\u0007', ship: '' });
  assert.equal(r.profile.captain, 'bCalico/b Jack');
  assert.equal(r.profile.ship, 'The Black Horizon');
  for (let i = 0; i < 10; i++) pm.create({ captain: `C${i}` });
  assert.equal(pm.list.length, 8);
  assert.equal(pm.create({ captain: 'One more' }).reason, 'full');
});

test('export → import round-trips; garbage is refused', () => {
  const pm = new ProfileManager(memStorage());
  const { profile } = pm.create({ captain: 'Mary Read', ship: 'Ranger', crest: 'eye' });
  profile.save.gold = 4321; profile.save.upgrades.hull = 3;
  const text = pm.exportProfile(profile.id);
  const other = new ProfileManager(memStorage());
  const r = other.importProfile(text);
  assert.equal(r.ok, true);
  assert.equal(other.list[0].save.gold, 4321);
  assert.equal(other.list[0].save.upgrades.hull, 3);
  assert.equal(other.importProfile('not json').reason, 'json');
  assert.equal(other.importProfile('{"kind":"other"}').reason, 'kind');
  // Importing the same captain again replaces rather than duplicates.
  assert.equal(other.importProfile(text).replaced, true);
  assert.equal(other.list.length, 1);
});

test('a pre-logbook save migrates into a first captain', () => {
  const st = memStorage({ [LEGACY_KEY]: JSON.stringify({ gold: 777, relics: 2 }) });
  const pm = new ProfileManager(st);
  assert.equal(pm.list.length, 1);
  assert.equal(pm.active.save.gold, 777);
  assert.equal(pm.active.save.relics, 2);
});

test('broken stores are repaired', () => {
  const s = sanitizeStore({ active: 'x', list: [null, { id: 'bad id!', captain: 7, save: 'nope' }, 'str'] });
  assert.equal(s.list.length, 1);
  assert.equal(s.active, null);
  assert.equal(s.list[0].save.gold, 250);
  const pm = new ProfileManager(memStorage({ [STORE_KEY]: '{oops' }));
  assert.equal(pm.list.length, 0);
});

test('notoriety ranks climb from Swab to Dread Sovereign', () => {
  const base = { stats: { plundered: 0, sunk: 0, boarded: 0 }, bossesBeaten: 0, relics: 0 };
  assert.equal(rankFor(base).name, 'Swab');
  assert.equal(rankFor({ ...base, stats: { plundered: 2000 } }).name, 'Deckhand');
  assert.equal(rankFor({ ...base, bossesBeaten: 5, stats: { plundered: 20000 } }).name, 'Dread Sovereign');
  assert.equal(notoriety({ ...base, stats: { sunk: 2, boarded: 1 } }), 500);
  assert.equal(formatPlaytime(125), '2 min');
  assert.equal(formatPlaytime(3 * 3600 + 120), '3 h 2 min');
});
