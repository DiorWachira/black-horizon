import { test, expect } from '@playwright/test';
import { openGame, state, advance, press, start, clearSea } from './helpers.js';

test.describe('captains, shanties, camera, craft', () => {
  test('logbook: create a captain on launch, earn gold, and it persists across a reload', async ({ page }) => {
    const errors = await openGame(page, { profile: false, guideSeen: true });
    const log = page.locator('#logbook');
    await expect(log).toBeVisible();
    // Validation: a name is required.
    await page.locator('#lb-form button[type=submit]').click();
    await expect(page.locator('#lb-name-err')).toBeVisible();
    await page.fill('#lb-captain', "Grace O'Malley");
    await page.fill('#lb-ship', 'The Sea Queen');
    await page.locator('.crest', { hasText: 'Black sun' }).click();
    await page.locator('#lb-form button[type=submit]').click();
    await expect(log).toBeHidden();
    await expect(page.locator('#title-captain')).toHaveText("Captain Grace O'Malley");
    let s = await state(page);
    expect(s.captain.name).toBe("Grace O'Malley");
    expect(s.captain.rank).toBe('Swab');
    // Earn, then reload in the same tab: the session captain continues.
    await page.evaluate(() => { const g = window.__bh._game; g.runStats = { gold: 0, kills: 0 }; g.earn(2000); g.save.relics = 1; g.saveProgress(); });
    await page.reload();
    await page.waitForFunction(() => !!window.__bh);
    await expect(page.locator('#logbook')).toBeHidden();
    s = await state(page);
    expect(s.captain.name).toBe("Grace O'Malley");
    expect(s.player.gold).toBe(2250);
    expect(s.relics).toBe(1);
    expect(s.captain.rank).toBe('Deckhand');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bh.profiles')));
    expect(saved.list[0].save.look.emblem).toBe('sun');
    expect(errors).toEqual([]);
  });

  test('logbook: a second captain, switching, and export → import', async ({ page }) => {
    await openGame(page);
    await page.locator('#btn-captain').click();
    await page.fill('#lb-captain', 'Ching Shih');
    await page.locator('#lb-form button[type=submit]').click();
    await expect(page.locator('#title-captain')).toHaveText('Captain Ching Shih');
    await page.locator('#btn-captain').click();
    await expect(page.locator('#lb-list .captain')).toHaveCount(2);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#lb-export').click()]);
    expect(download.suggestedFilename()).toBe('captain-ching-shih.json');
    const chunks = [];
    for await (const c of await download.createReadStream()) chunks.push(c);
    const text = Buffer.concat(chunks).toString();
    expect(JSON.parse(text).kind).toBe('black-horizon-captain');
    // Strike her, then import her back from the file.
    await page.locator('.captain', { hasText: 'Ching Shih' }).getByRole('button', { name: /Strike/ }).click();
    await page.locator('.captain', { hasText: 'Ching Shih' }).getByRole('button', { name: /for good/ }).click();
    await expect(page.locator('#lb-list .captain')).toHaveCount(1);
    await page.setInputFiles('#lb-import', { name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('#lb-list .captain')).toHaveCount(2);
    await expect(page.locator('#lb-status')).toContainText('Ching Shih');
    await page.locator('.captain', { hasText: 'Tester' }).getByRole('button', { name: /Take the helm|Continue/ }).click();
    await expect(page.locator('#title-captain')).toHaveText('Captain Tester');
  });

  test('the sailing score starts when cruising, M toggles it, combat cuts it off with a callout', async ({ page }) => {
    await openGame(page, { shanties: true });
    await page.locator('#btn-sail').click(); // a real click unlocks Web Audio
    await clearSea(page);
    await page.evaluate(() => { const p = window.__bh._game.player; p.trimIndex = 2; p.sail.trim = 1; window.__bh._game.playerFiredAt = -99; });
    await advance(page, 7);
    let s = await state(page);
    expect(s.shanty.on).toBe(true);
    expect(s.shanty.playing).toBe(true);
    await expect(page.locator('#shanty-line')).not.toHaveText('', { timeout: 8000 });
    await expect(page.locator('#shanty-line')).toContainText(s.shanty.song);
    // N skips to the next song.
    const before = s.shanty.song;
    await press(page, 'KeyN'); await advance(page, 0.1);
    expect((await state(page)).shanty.song).not.toBe(before);
    // M silences the crew (and the HUD button says so).
    await press(page, 'KeyM'); await advance(page, 0.1);
    s = await state(page);
    expect(s.shanty.on).toBe(false);
    expect(s.shanty.playing).toBe(false);
    await expect(page.locator('#btn-shanty')).toHaveAttribute('aria-pressed', 'false');
    // Back on, singing again, then a hostile frigate appears.
    await page.locator('#btn-shanty').click();
    await advance(page, 6);
    expect((await state(page)).shanty.playing).toBe(true);
    await page.evaluate(() => window.__bh.spawn('frigate', 200, Math.PI / 2, { aggro: true }));
    await advance(page, 0.3);
    expect((await state(page)).shanty.playing).toBe(false);
    await expect(page.locator('#shanty-line')).toHaveText('Man the guns, Captain!');
  });

  test('Q and E broadsides: guns, smoke and water plumes, and audio', async ({ page }) => {
    const errors = await openGame(page);
    await page.locator('#btn-sail').click();
    await clearSea(page);
    await press(page, 'KeyQ'); await advance(page, 0.6);
    let s = await state(page);
    expect(s.combat.fired).toBe(9);
    expect(s.combat.smoke).toBeGreaterThan(20);
    expect(s.combat.fire).toBeGreaterThan(0);
    await press(page, 'KeyE'); await advance(page, 4);
    s = await state(page);
    expect(s.combat.fired).toBe(18);
    expect(s.combat.splashes).toBeGreaterThan(5);
    expect(await page.evaluate(() => window.__bh._game.audio.enabled)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('C cycles the cameras; a full broadside in the battle cam tracks the ball at 0.35×', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    const names = [];
    for (let i = 0; i < 3; i++) { await press(page, 'KeyC'); await advance(page, 0.5); names.push((await state(page)).cam.name); }
    expect(names).toEqual(['Low-water bow cam', 'Cinematic battle cam', 'Tactical helm cam']);
    await press(page, 'KeyC'); await advance(page, 0.05);
    await press(page, 'KeyC'); await advance(page, 0.05);
    expect((await state(page)).cam.mode).toBe(2);
    await expect(page.locator('#cammode')).toContainText('Cinematic battle cam');
    await press(page, 'KeyE');
    // The tracking shot starts when the middle gun fires.
    await page.evaluate(() => { const g = window.__bh._game; for (let i = 0; i < 20; i++) { g.step(1 / 60); g.frame(1 / 60); } });
    const s = await state(page);
    expect(s.cam.tracking).toBe(true);
    expect(s.cam.timeScale).toBeCloseTo(0.35, 2);
    // Slow motion: 1 s of real time moves the sim about 0.35 s.
    const t0 = (await state(page)).t;
    await page.evaluate(() => { const g = window.__bh._game; for (let i = 0; i < 60; i++) g.tick(1 / 60); });
    const t1 = (await state(page)).t;
    expect(t1 - t0).toBeGreaterThan(0.25);
    expect(t1 - t0).toBeLessThan(0.5);
    await page.evaluate(() => { const g = window.__bh._game; for (let i = 0; i < 300; i++) g.tick(1 / 60); });
    expect((await state(page)).cam.timeScale).toBe(1);
  });

  test('close-up craft: crew aboard, wheel and rudder follow the helm, grapples fly when boarding', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    expect((await state(page)).crew).toBeGreaterThanOrEqual(8);
    await page.evaluate(() => window.__bh.hold('KeyD'));
    await advance(page, 1);
    const turn = await page.evaluate(() => { const m = window.__bh._game.player.model; return { wheel: m.wheel.rotation.z, rudder: m.rudder.rotation.y }; });
    await page.evaluate(() => window.__bh.hold('KeyD', false));
    expect(turn.wheel).toBeLessThan(-0.5);
    expect(turn.rudder).toBeGreaterThan(0.1);
    // Boarding throws four iron hooks with ropes.
    const id = await page.evaluate(() => { const id = window.__bh.spawn('merchant', 18, -Math.PI / 2); const e = window.__bh.enemy(id); e.crew = 3; e.think = () => null; e.maxSpeed = 0.01; return id; });
    await advance(page, 0.2);
    await press(page, 'KeyF');
    await advance(page, 1);
    const hooks = await page.evaluate(() => window.__bh._game.player.grapples?.hooks.length ?? 0);
    expect(hooks).toBe(4);
    await advance(page, 3);
    expect((await state(page)).enemies.find((e) => e.id === id).surrendered).toBe(true);
  });

  test('distance detail: far ships are simplified or not drawn, near ships in full', async ({ page }) => {
    await openGame(page);
    await start(page, 'voyage');
    await clearSea(page);
    await page.evaluate(() => { window.__bh.spawn('sloop', 120, 1); window.__bh.spawn('sloop', 800, 1); window.__bh.spawn('sloop', 2200, 1); window.__bh.calm(); });
    await advance(page, 0.5);
    const lods = (await state(page)).lods;
    expect(lods).toEqual([0, 1, 2]);
    const vis = await page.evaluate(() => window.__bh._game.enemies.map((e) => [e.root.visible, e.model.detail.visible]));
    expect(vis[0]).toEqual([true, true]);
    expect(vis[1]).toEqual([true, false]);
    expect(vis[2][0]).toBe(false);
    // The horizon keeps its distant sails as cheap silhouettes.
    expect(await page.evaluate(() => window.__bh._game.horizon.sails.length)).toBeGreaterThan(5);
  });
  test('rendering: composer pipeline, PBR hull and the custom-model hook', async ({ page }) => {
    const errors = await openGame(page, { url: '/?seed=7&nolock' });
    await start(page, 'voyage');
    await page.waitForFunction(() => !!window.__bh._game.composer, null, { timeout: 60_000 });
    // The CDN build minifies class names, so check the passes by identity and shape.
    const p = await page.evaluate(() => { const g = window.__bh._game; const ps = g.composer.passes; return { n: ps.length, render: ps[0].scene === g.scene && ps[0].camera === g.camera, bloom: ps[1] === g.bloom && typeof ps[1].strength === 'number', last: g.composer.renderToScreen === true && g.composer.isLastEnabledPass(ps.length - 1) }; });
    expect(p).toEqual({ n: 5, render: true, bloom: true, last: true });
    const hull = await page.evaluate(() => { const m = window.__bh._game.player.model.hull.material; return { type: m.type, clearcoat: m.clearcoat }; });
    expect(hull.type).toBe('MeshPhysicalMaterial');
    // A stand-in model replaces the procedural visuals; gameplay keeps running underneath.
    await page.evaluate(() => { const T = window.__bh.THREE; const box = new T.Mesh(new T.BoxGeometry(10, 6, 38), new T.MeshStandardMaterial()); box.name = 'customShip'; window.__bh._game.player.setCustomVisual(box); });
    const vis = await page.evaluate(() => { const b = window.__bh._game.player.model.body; return { custom: b.getObjectByName('customShip').visible, hull: window.__bh._game.player.model.hull.visible }; });
    expect(vis).toEqual({ custom: true, hull: false });
    await press(page, 'KeyE'); await advance(page, 1);
    expect((await state(page)).combat.fired).toBe(9);
    expect(errors).toEqual([]);
  });
});
