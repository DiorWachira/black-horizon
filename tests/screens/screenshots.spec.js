// Captures README and design-review screenshots. Run alone:
//   npm run screenshots
// SwiftShader renders slowly at full quality, so every shot settles the
// simulation with window.__bh.advance() and then forces a render.
import { test } from '@playwright/test';

const OUT = 'docs/screenshots';
const URL = '/?seed=7&nolock';
const CAPTAIN = { id: 'cap-shots', captain: 'Anne Bonny', ship: 'The Black Horizon', crest: 'skull' };

async function open(page, { guide = true, captain = true, w = 1440, h = 900 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(([g, c, cap]) => {
    try {
      if (g) localStorage.setItem('bh.guide.seen', '1'); else localStorage.removeItem('bh.guide.seen');
      localStorage.removeItem('bh.profiles');
      if (c) {
        localStorage.setItem('bh.profiles', JSON.stringify({ v: 1, active: cap.id, list: [{ ...cap, save: { gold: 4200, relics: 3, bossesBeaten: 2, stats: { plundered: 6400, sunk: 14, boarded: 5, playtime: 7300 }, settings: { shanties: false } } }] }));
        sessionStorage.setItem('bh.session', cap.id);
      } else sessionStorage.removeItem('bh.session');
    } catch { /* */ }
  }, [guide, captain, CAPTAIN]);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__bh, null, { timeout: 180_000 });
  await page.waitForTimeout(800);
}

/** Settle the sim and camera, then draw one frame. */
async function settle(page, seconds = 3) {
  await page.evaluate((s) => { window.__bh.advance(s); document.getElementById('banner').hidden = true; window.__bh.render(); }, seconds);
  await page.waitForTimeout(400);
}
async function shot(page, name) { await page.screenshot({ path: `${OUT}/${name}.png` }); }

/** Start a voyage in calm open water, then run an optional setup function in the page. */
async function voyage(page, weather, setup = null) {
  await page.evaluate((wx) => {
    window.__bh.start('voyage');
    window.__bh.weather(wx);
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9;
    const p = g.player; p.trimIndex = 2; p.sail.trim = 1; p.sail.speed = 8;
  }, weather);
  if (setup) await page.evaluate(setup);
}

test('title and logbook', async ({ page }) => {
  await open(page, { guide: true, captain: false });
  await page.waitForSelector('#logbook[open]');
  await settle(page, 2);
  await shot(page, 'logbook');
  await page.fill('#lb-captain', 'Anne Bonny');
  await page.fill('#lb-ship', 'The Black Horizon');
  await page.click('#lb-form button[type=submit]');
  await settle(page, 3);
  await shot(page, 'title');
});

test('voyage noon broadside', async ({ page }) => {
  await open(page);
  await voyage(page, 'noon', () => { const g = window.__bh._game; const p = g.player; const id = window.__bh.spawn('frigate', 95, -Math.PI / 2 + 0.1, { aggro: false }); const e = window.__bh.enemy(id); e.think = () => null; e.heading = p.heading; e.sail.speed = 8; window.__bh.look(p.heading + Math.PI - 0.95, 0.16); });
  await settle(page, 3);
  await page.evaluate(() => { window.__bh.press('KeyE'); window.__bh.advance(0.5); window.__bh.render(); });
  await page.waitForTimeout(300);
  await shot(page, 'broadside');
});

test('the ship up close', async ({ page }) => {
  await open(page);
  await voyage(page, 'noon', () => { const g = window.__bh._game; const p = g.player; window.__bh.look(p.heading + Math.PI - 0.9, 0.2); });
  await settle(page, 4);
  await shot(page, 'ship');
  await page.evaluate(() => { const g = window.__bh._game; g.camYaw = g.player.heading + Math.PI * 0.5; g.camPitch = 0.5; });
  await settle(page, 2);
  await shot(page, 'deck');
});

test('bow cam and battle cam', async ({ page }) => {
  await open(page);
  await voyage(page, 'sunset');
  await page.evaluate(() => window.__bh.press('KeyC'));
  await settle(page, 4);
  await shot(page, 'bow-cam');
  await page.evaluate(() => { window.__bh.press('KeyC'); const id = window.__bh.spawn('frigate', 120, -Math.PI / 2, { aggro: false }); window.__bh.enemy(id).think = () => null; });
  await settle(page, 4);
  await shot(page, 'battle-cam');
  await page.evaluate(() => { window.__bh.press('KeyE'); const g = window.__bh._game; for (let i = 0; i < 40; i++) g.tick(1 / 60); window.__bh.render(); });
  await page.waitForTimeout(300);
  await shot(page, 'bullet-track');
});

test('shanty on the open sea', async ({ page }) => {
  await open(page);
  await page.click('#btn-sail');
  await page.evaluate(() => {
    const g = window.__bh._game; g.voyage.spawnT = 1e9; window.__bh.weather('noon'); window.__bh.teleport(900, -900, 0.4);
    g.save.settings.shanties = true; g.updateShantyButton();
    g.showShanty('The sailing score', 'Black Horizon', false);
    window.__bh.look(g.player.heading + Math.PI - 0.6, 0.2);
  });
  await settle(page, 3);
  await page.evaluate(() => window.__bh._game.showShanty('The sailing score', 'Black Horizon', false));
  await shot(page, 'shanty');
});

test('sea chart and minimal HUD', async ({ page }) => {
  await open(page);
  await voyage(page, 'noon', () => { const g = window.__bh._game; const p = g.player; g.waypoints = [{ x: p.x + 420, z: p.z + 380 }, { x: p.x + 900, z: p.z - 200 }, { x: g.world.harbor.x, z: g.world.harbor.z, label: 'Port Tortuga' }]; window.__bh.look(p.heading + Math.PI - 0.7, 0.2); });
  await settle(page, 2);
  await page.evaluate(() => { window.__bh._game.chart.open(); });
  await page.waitForTimeout(600);
  // SwiftShader starves CSS animations; finish the dialog's open animation, then redraw the chart at its true size.
  await page.evaluate(() => { document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* infinite */ } }); window.__bh._game.chart.resize(); });
  await settle(page, 0.1);
  await shot(page, 'chart');
  await page.evaluate(() => { const g = window.__bh._game; g.chart.close(); g.setMinimalHud(true); });
  await settle(page, 2);
  await shot(page, 'minimal-hud');
});

test('midnight bioluminescence', async ({ page }) => {
  await open(page);
  await voyage(page, 'midnight', () => { const g = window.__bh._game; const p = g.player; p.sail.speed = 10; window.__bh.look(p.heading + Math.PI - 0.6, 0.3); });
  await settle(page, 4);
  await shot(page, 'midnight');
});

test('hurricane', async ({ page }) => {
  await open(page);
  await voyage(page, 'hurricane', () => { const g = window.__bh._game; const p = g.player; p.trimIndex = 1; p.sail.trim = 0.5; window.__bh.look(p.heading + Math.PI - 1.2, 0.08); });
  await settle(page, 4);
  await shot(page, 'hurricane');
});

test('ghost galleon in the emerald fog', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__bh.start('armada'));
  await page.evaluate(() => window.__bh.advance(9));
  await page.evaluate(() => {
    const g = window.__bh._game; const b = g.bossShip; const p = g.player;
    window.__bh.look(Math.atan2(p.x - b.x, p.z - b.z) + 0.35, 0.1);
  });
  await settle(page, 2);
  await shot(page, 'armada');
});

test('kraken', async ({ page }) => {
  await open(page);
  await voyage(page, 'sunset', () => { const g = window.__bh._game; const p = g.player; p.sail.speed = 2; window.__bh.kraken(); });
  await page.evaluate(() => window.__bh.advance(5));
  await page.evaluate(() => window.__bh.look(window.__bh._game.player.heading + Math.PI - 0.7, 0.32));
  await settle(page, 2);
  await shot(page, 'kraken');
});

test('gauntlet', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__bh.start('gauntlet'));
  await page.evaluate(() => window.__bh.advance(6));
  await page.evaluate(() => { const g = window.__bh._game; const p = g.player; window.__bh.look(Math.atan2(p.x - g.gauntlet.x, p.z - g.gauntlet.z) - 0.2, 0.45); });
  await settle(page, 2);
  await shot(page, 'gauntlet');
});

test('shipwright', async ({ page }) => {
  await open(page);
  await page.click('#btn-title-yard');
  await settle(page, 3);
  await shot(page, 'shipwright');
  await page.click('#tab-look');
  await page.click('[data-look="stain:crimson"]');
  await page.click('[data-look="sail:bone"]');
  await page.click('[data-look="figurehead:skull"]');
  await settle(page, 3);
  await shot(page, 'livery');
});

test('guide and help', async ({ page }) => {
  await open(page, { guide: false });
  await page.click('[data-invite="start"]');
  await page.waitForTimeout(600);
  await shot(page, 'guide-title');
  await page.click('[data-coach="next"]');
  await page.click('[data-coach="next"]');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__bh.render());
  await shot(page, 'guide-game');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Slash');
  await page.waitForTimeout(600);
  await shot(page, 'help');
});

test('spyglass', async ({ page }) => {
  await open(page);
  await voyage(page, 'noon', () => { const g = window.__bh._game; const p = g.player; const id = window.__bh.spawn('frigate', 260, 0.0, { aggro: false }); window.__bh.enemy(id).think = () => null; window.__bh.look(p.heading + Math.PI, 0.18); g.mouse.spy = true; });
  await settle(page, 3);
  await shot(page, 'spyglass');
});

test('mobile title', async ({ page }) => {
  await open(page, { w: 390, h: 844 });
  await settle(page, 2);
  await shot(page, 'mobile-title');
  await page.evaluate(() => window.__bh.start('voyage'));
  await settle(page, 2);
  await shot(page, 'mobile-voyage');
});
