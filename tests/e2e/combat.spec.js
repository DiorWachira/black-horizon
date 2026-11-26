import { test, expect } from '@playwright/test';
import { openGame, state, advance, press, start, clearSea } from './helpers.js';

/** Spawn a calm target abeam to starboard at `dist` metres, holding station. */
async function target(page, kind, dist = 80, side = -1) {
  return page.evaluate(([k, d, s]) => {
    const id = window.__bh.spawn(k, d, s * Math.PI / 2, { aggro: false });
    const e = window.__bh.enemy(id);
    e.maxSpeed = 0.01; e.sail.speed = 0; e.think = () => null;
    const p = window.__bh._game.player;
    p.sail.speed = 0; p.trimIndex = 0; p.sail.trim = 0;
    return id;
  }, [kind, dist, side]);
}

const enemyById = (page, id) => page.evaluate((i) => window.__bh.state().enemies.find((e) => e.id === i), id);

test.describe('broadsides and shot', () => {
  test('a starboard broadside ripples nine guns and holes the target', async ({ page }) => {
    const errors = await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    const id = await target(page, 'frigate', 75);
    await page.evaluate(() => window.__bh.look(window.__bh._game.player.heading + Math.PI / 2, 0.2));
    expect((await state(page)).aimSide).toBe('starboard');
    await press(page, 'KeyE');
    await advance(page, 0.1);
    // Mid-ripple: some guns have fired, some have not yet (45 ms stagger).
    const mid = await state(page);
    expect(mid.player.loadedStarboard).toBeGreaterThan(0);
    expect(mid.player.loadedStarboard).toBeLessThan(9);
    await advance(page, 2.5);
    const s = await state(page);
    expect(s.combat.fired).toBe(9);
    expect(s.player.loadedStarboard).toBe(0);
    await expect(page.locator('#rack-starboard .lid[data-loaded="false"]')).toHaveCount(9);
    const e = await enemyById(page, id);
    expect(e.hull).toBeLessThan(e.hullMax);
    // Reload brings the lids back open.
    await advance(page, 6);
    expect((await state(page)).player.loadedStarboard).toBe(9);
    expect(errors).toEqual([]);
  });

  test('chainshot tears sails, grapeshot thins the crew', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    const id = await target(page, 'merchant', 60);
    await press(page, 'Digit2'); await advance(page, 0.05);
    expect((await state(page)).ammo).toBe('chain');
    await page.evaluate(() => window.__bh.look(window.__bh._game.player.heading + Math.PI / 2, 0.05));
    await press(page, 'KeyE'); await advance(page, 3);
    const a = await enemyById(page, id);
    expect(a.sails).toBeLessThan(110);
    await advance(page, 5);
    await press(page, 'Digit3'); await advance(page, 0.05);
    await press(page, 'KeyE'); await advance(page, 3);
    const b = await enemyById(page, id);
    expect(b.crew).toBeLessThan(45);
  });

  test('broken crews can be boarded with F for double gold and repairs', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    const id = await target(page, 'merchant', 16);
    await page.evaluate((i) => { const e = window.__bh.enemy(i); e.crew = 4; const p = window.__bh._game.player; p.hull = 40; }, id);
    await advance(page, 0.3);
    await expect(page.locator('#prompt')).toContainText('board');
    const gold0 = (await state(page)).player.gold;
    await press(page, 'KeyF');
    await advance(page, 3);
    const s = await state(page);
    expect(s.player.gold).toBeGreaterThan(gold0 + 300);
    expect(s.player.hull).toBeGreaterThan(40);
    expect(s.enemies.find((e) => e.id === id).surrendered).toBe(true);
  });

  test('a stern powder keg blows when a pursuer runs into it', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    const kegs0 = (await state(page)).player.kegs;
    await press(page, 'Space'); await advance(page, 0.1);
    const s1 = await state(page);
    expect(s1.player.kegs).toBe(kegs0 - 1);
    expect(s1.combat.kegs).toBe(1);
    // Put a sloop right on top of the keg.
    await page.evaluate(() => {
      const k = window.__bh._game.combat.kegs[0];
      const p = window.__bh._game.player;
      const id = window.__bh.spawn('sloop', 1, 0);
      const e = window.__bh.enemy(id);
      e.x = k.x + 3; e.z = k.z + 3; e.think = () => null; p.x += 80;
      window.__keg = id;
    });
    await advance(page, 2);
    const s2 = await state(page);
    expect(s2.combat.kegBlasts).toBe(1);
    const e = s2.enemies.find((x) => x.id === s2.enemies[s2.enemies.length - 1].id);
    expect(e.hull).toBeLessThan(70);
  });

  test('enemy frigates fight back', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => window.__bh.spawn('frigate', 130, Math.PI / 2, { aggro: true, accuracy: 1 }));
    // The player heaves to; the frigate has to work round to bring her guns to bear.
    await page.evaluate(() => { const p = window.__bh._game.player; p.trimIndex = 0; p.sail.trim = 0; p.sail.speed = 0; });
    let s;
    for (let i = 0; i < 12; i++) {
      s = await advance(page, 5);
      if (s.combat.fired > 0 && s.player.hull < s.player.hullMax) break;
    }
    expect(s.combat.fired).toBeGreaterThan(0);
    expect(s.player.hull).toBeLessThan(s.player.hullMax);
  });

  test('the Kraken rises, slams the deck and dies to weak-spot hits', async ({ page }) => {
    const errors = await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => window.__bh.kraken());
    await advance(page, 14);
    const s = await state(page);
    expect(s.kraken.active).toBe(true);
    expect(s.player.hull).toBeLessThan(s.player.hullMax);
    // Burst every weak spot.
    await page.evaluate(() => {
      const k = window.__bh._game.kraken;
      for (const tn of k.tentacles) for (let i = 0; i < 3; i++) k.damage(tn, 1, true);
    });
    await advance(page, 4);
    const s2 = await state(page);
    expect(s2.kraken.alive).toBe(0);
    expect(s2.kraken.state).toBe('defeated');
    expect(errors).toEqual([]);
  });
});
