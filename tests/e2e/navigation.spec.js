import { test, expect } from '@playwright/test';
import { openGame, state, advance, press, start, clearSea } from './helpers.js';

test.describe('chart, waypoints, minimal HUD and upwind sailing', () => {
  test('G opens the chart; clicking the sea sets waypoints the compass follows', async ({ page }) => {
    const errors = await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await press(page, 'KeyG');
    await advance(page, 0.05);
    const chart = page.locator('#chart');
    await expect(chart).toBeVisible();
    expect((await state(page)).phase).toBe('chartopen');
    // Two clicks on open water become waypoints 1 and 2.
    const box = await page.locator('#chart-canvas').boundingBox();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.35);
    let s = await state(page);
    expect(s.waypoints.length).toBe(2);
    await expect(page.locator('#chart-status')).toContainText('2 waypoints');
    // Quick buttons: Port Tortuga.
    await chart.getByRole('button', { name: 'Port Tortuga' }).click();
    s = await state(page);
    expect(s.waypoints.length).toBe(3);
    expect(s.waypoints[2].label).toBe('Port Tortuga');
    // Clicking a waypoint removes it.
    const wp = s.waypoints[0];
    const [px, py] = await page.evaluate(([x, z]) => {
      const c = window.__bh._game.chart; const [sx, sy] = c.toScreen(x, z); const r = c.canvas.getBoundingClientRect();
      return [r.left + sx * (r.width / c.canvas.width), r.top + sy * (r.height / c.canvas.height)];
    }, [wp.x, wp.z]);
    await page.mouse.click(px, py);
    expect((await state(page)).waypoints.length).toBe(2);
    await page.keyboard.press('Escape');
    await expect(chart).toBeHidden();
    expect((await state(page)).phase).toBe('play');
    // The compass leads to waypoint 1, and a light column marks it at sea.
    await advance(page, 0.3);
    s = await state(page);
    expect(s.compass).toMatch(/^Waypoint 1/);
    await expect(page.locator('#compass-target')).toContainText('Waypoint 1');
    const beacon = await page.evaluate(() => window.__bh._game.beacons[0].col.visible);
    expect(beacon).toBe(true);
    // Arrive at it: it is retired and waypoint 2 takes over.
    await page.evaluate(() => { const w = window.__bh._game.waypoints[0]; window.__bh.teleport(w.x, w.z); });
    await advance(page, 0.3);
    s = await state(page);
    expect(s.waypoints.length).toBe(1);
    expect(s.waypoints[0].label).toBe('Port Tortuga');
    expect(errors).toEqual([]);
  });

  test('H hides everything but the wind rose and the compass, and it is remembered', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await press(page, 'KeyH');
    await advance(page, 0.1);
    await expect(page.locator('#helm')).toBeHidden();
    await expect(page.locator('#objective')).toBeHidden();
    await expect(page.locator('#hud-gold')).toBeHidden();
    await expect(page.locator('#windrose')).toBeVisible();
    await expect(page.locator('#compass')).toBeVisible();
    await expect(page.locator('#btn-hud')).toBeVisible();
    await expect(page.locator('#btn-hud')).toHaveAttribute('aria-pressed', 'true');
    // Persisted per captain: still minimal after a reload.
    await page.evaluate(() => window.__bh._game.saveProgress());
    await page.reload();
    await page.waitForFunction(() => !!window.__bh);
    await start(page, 'voyage');
    expect((await state(page)).minimalHud).toBe(true);
    await expect(page.locator('#helm')).toBeHidden();
    await page.locator('#btn-hud').click();
    await expect(page.locator('#helm')).toBeVisible();
  });

  test('sailing 25° off the wind now makes way (the in-irons wedge is narrow)', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => {
      const g = window.__bh._game;
      g.windBase = 0; g.t = 0;
      const p = g.player; p.heading = Math.PI - 25 * Math.PI / 180; p.sail.speed = 0; p.trimIndex = 2; p.sail.trim = 1;
    });
    await advance(page, 10);
    const s = await state(page);
    expect(s.player.speed).toBeGreaterThan(4);
    await expect(page.locator('#rose-pos')).toHaveText('Close-hauled');
  });
});
