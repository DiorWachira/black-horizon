import { test, expect } from '@playwright/test';
import { openGame, state, advance, press, start, clearSea } from './helpers.js';

test.describe('sailing', () => {
  test('voyage starts at Tortuga with a bounty, HUD and no console errors', async ({ page }) => {
    const errors = await openGame(page);
    await expect(page.locator('#title')).toBeVisible();
    await page.locator('#btn-sail').click();
    await expect(page.locator('#hud')).toBeVisible();
    const s = await state(page);
    expect(s.mode).toBe('voyage');
    expect(s.phase).toBe('play');
    expect(s.bounty).not.toBeNull();
    await advance(page, 1);
    await expect(page.locator('#obj-title')).not.toHaveText('—');
    await expect(page.locator('#rack-port .lid')).toHaveCount(9);
    await expect(page.locator('#rack-starboard .lid[data-loaded="true"]')).toHaveCount(9);
    expect(errors).toEqual([]);
  });

  test('sail trim stages, wind angle and the helm', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    // Broad reach: heading 125° off the wind.
    const wind = await page.evaluate(() => window.__bh._game.windAngle);
    await page.evaluate((w) => { const p = window.__bh._game.player; p.heading = w + Math.PI - 2.2; p.sail.speed = 0; window.__bh._game.windBase = w; }, wind);
    await press(page, 'KeyS'); await advance(page, 0.1);
    expect((await state(page)).player.trimIndex).toBe(0);
    await advance(page, 6);
    const furled = (await state(page)).player.speed;
    await press(page, 'KeyW'); await advance(page, 0.1);
    await press(page, 'KeyW'); await advance(page, 0.1);
    expect((await state(page)).player.trimIndex).toBe(2);
    await advance(page, 14);
    const full = (await state(page)).player.speed;
    expect(full).toBeGreaterThan(furled + 3);
    await expect(page.locator('#trim-name')).toHaveText('Full billow');
    // The helm turns the ship.
    const h0 = (await state(page)).player.heading;
    await page.evaluate(() => window.__bh.hold('KeyD'));
    await advance(page, 2);
    await page.evaluate(() => window.__bh.hold('KeyD', false));
    const h1 = (await state(page)).player.heading;
    expect(Math.abs(h1 - h0)).toBeGreaterThan(0.1);
  });

  test('pointing into the wind stalls the ship (in irons)', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => {
      const g = window.__bh._game;
      g.windBase = 0; g.t = 0;
      const p = g.player; p.heading = Math.PI; p.sail.speed = 6; p.trimIndex = 2; p.sail.trim = 1;
    });
    await advance(page, 12);
    const s = await state(page);
    expect(s.player.speed).toBeLessThan(2);
    await expect(page.locator('#rose-pos')).toHaveText('In irons');
  });

  test('hull floats on the waves: it pitches and rolls but never sinks or flies', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => window.__bh.weather('hurricane'));
    let minY = 99, maxY = -99, maxRoll = 0, maxPitch = 0;
    for (let i = 0; i < 12; i++) {
      const s = (await advance(page, 0.5)).player;
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
      maxRoll = Math.max(maxRoll, Math.abs(s.roll)); maxPitch = Math.max(maxPitch, Math.abs(s.pitch));
      expect(Number.isFinite(s.x + s.z + s.y + s.roll + s.pitch)).toBe(true);
    }
    expect(maxY - minY).toBeGreaterThan(0.5);
    expect(maxY).toBeLessThan(8);
    expect(minY).toBeGreaterThan(-8);
    expect(maxRoll + maxPitch).toBeGreaterThan(0.02);
  });

  test('lanterns douse with L, weather cycles with T', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await press(page, 'KeyL'); await advance(page, 0.2);
    expect((await state(page)).player.lanterns).toBe(false);
    await expect(page.locator('#lamp-state')).toHaveText('Dark');
    expect((await state(page)).weather.from).toBe('noon');
    await press(page, 'KeyT'); await advance(page, 7);
    await press(page, 'KeyT'); await advance(page, 7);
    const w = (await state(page)).weather;
    expect(w.to).toBe('midnight');
    expect(w.u).toBeGreaterThan(0.9);
    expect(w.night).toBeGreaterThan(0.8);
  });

  test('random-input stress: 45 s of helm, guns and kegs leave everything finite', async ({ page }) => {
    const errors = await openGame(page);
    await start(page, 'voyage');
    await page.evaluate(() => { window.__bh.spawn('frigate', 140, Math.PI / 2, { aggro: true }); window.__bh.spawn('raider', 160, -Math.PI / 2, { aggro: true }); });
    const codes = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'Digit1', 'Digit2', 'Digit3', 'KeyL', 'KeyF'];
    for (let i = 0; i < 90; i++) {
      await page.evaluate((c) => { window.__bh.press(c); if (Math.random() < 0.3) window.__bh.hold(c); else window.__bh.hold(c, false); }, codes[i % codes.length]);
      const s = await advance(page, 0.5);
      for (const v of [s.player.x, s.player.z, s.player.y, s.player.speed, s.player.heading, s.player.hull]) expect(Number.isFinite(v)).toBe(true);
      for (const e of s.enemies) expect(Number.isFinite(e.x + e.z + e.hull)).toBe(true);
    }
    expect(errors).toEqual([]);
  });
});
