import { test, expect } from '@playwright/test';
import { openGame, state, advance, start } from './helpers.js';

test.describe('voyage modes', () => {
  test('Cursed Armada: ghost captains arrive one after another', async ({ page }) => {
    const errors = await openGame(page);
    await page.locator('#mode-armada').click();
    await page.locator('#btn-sail').click();
    await advance(page, 4);
    let s = await state(page);
    expect(s.mode).toBe('armada');
    const boss = s.enemies.find((e) => e.boss);
    expect(boss).toBeTruthy();
    expect(boss.kind).toBe('ghost');
    await expect(page.locator('#bossbar')).toBeVisible();
    await expect(page.locator('#boss-name')).toHaveText('Captain Morwenna Vane');
    await expect(page.locator('#boss-ship')).toHaveText('The Widow\'s Lament');
    expect(s.weather.curse).toBeGreaterThan(0.4);
    // Sink her: the next captain follows.
    await page.evaluate(() => { window.__bh._game.bossShip.hull = 0; });
    await advance(page, 8);
    s = await state(page);
    expect(s.arena.boss).toBe(1);
    const next = s.enemies.find((e) => e.boss && e.alive);
    expect(next).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('Maelstrom Gauntlet: waves of raiders and a whirlpool that pulls', async ({ page }) => {
    await openGame(page);
    await start(page, 'gauntlet');
    await advance(page, 4);
    let s = await state(page);
    expect(s.gauntlet.wave).toBe(1);
    expect(s.enemies.filter((e) => e.alive).length).toBeGreaterThan(1);
    // The vortex drags a ship with furled sails inward.
    const g = await page.evaluate(() => { const g = window.__bh._game; return { x: g.gauntlet.x, z: g.gauntlet.z }; });
    await page.evaluate(() => { const p = window.__bh._game.player; p.trimIndex = 0; p.sail.trim = 0; p.sail.speed = 0; });
    const d0 = Math.hypot(s.player.x - g.x, s.player.z - g.z);
    s = await advance(page, 6);
    const d1 = Math.hypot(s.player.x - g.x, s.player.z - g.z);
    expect(d1).toBeLessThan(d0);
    // Clear the wave: the next one comes.
    await page.evaluate(() => { for (const e of window.__bh._game.enemies) e.hull = 0; });
    await advance(page, 8);
    s = await state(page);
    expect(s.gauntlet.wave).toBe(2);
  });

  test('voyage: raising a relic pays and three relics wake a ghost galleon', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        const g = window.__bh._game;
        const r = g.world.relics.find((x) => !x.taken);
        window.__bh.teleport(r.x, r.z);
      });
      await advance(page, 0.2);
    }
    const s = await state(page);
    expect(s.relics).toBeGreaterThanOrEqual(3);
    expect(s.enemies.some((e) => e.kind === 'ghost')).toBe(true);
  });

  test('sinking ends the run with a summary and lets you sail again', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await page.evaluate(() => { window.__bh._game.player.hull = 0; });
    await advance(page, 0.2);
    await page.waitForTimeout(1900);
    await expect(page.locator('#end')).toBeVisible();
    await expect(page.locator('#end-kicker')).toHaveText('Sunk');
    await page.locator('[data-end="again"]').click();
    const s = await state(page);
    expect(s.player.alive).toBe(true);
    expect(s.phase).toBe('play');
  });

  test('shipwright: buying a refit spends gold and livery rebuilds the hull', async ({ page }) => {
    const errors = await openGame(page);
    await page.evaluate(() => window.__bh.give(2000));
    await page.locator('#btn-title-yard').click();
    await expect(page.locator('#yard')).toBeVisible();
    const gold0 = Number((await page.locator('#yard-gold').textContent()).replace(/\D/g, ''));
    await page.locator('[data-buy="cannons"]').click();
    const gold1 = Number((await page.locator('#yard-gold').textContent()).replace(/\D/g, ''));
    expect(gold1).toBe(gold0 - 350);
    await page.locator('#tab-look').click();
    await page.locator('[data-look="stain:crimson"]').click();
    await expect(page.locator('[data-look="stain:crimson"]')).toHaveAttribute('aria-pressed', 'true');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bh.profiles')).list[0].save);
    expect(saved.upgrades.cannons).toBe(1);
    expect(saved.look.stain).toBe('crimson');
    await page.evaluate(() => window.__bh.advance(1));
    await page.waitForTimeout(800);
    await page.keyboard.press('Escape');
    await expect(page.locator('#yard')).toBeHidden();
    expect(errors).toEqual([]);
  });
});
