// Captures README and design-review screenshots. Run alone:
//   npm run screenshots
import { test } from '@playwright/test';

const OUT = 'docs/screenshots';
const URL = '/?seed=7&nolock';

async function open(page, { guide = true, w = 1440, h = 900 } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript((g) => { try { if (g) localStorage.setItem('bh.guide.seen', '1'); else localStorage.removeItem('bh.guide.seen'); localStorage.removeItem('bh.save'); } catch { /* */ } }, guide);
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__bh, null, { timeout: 180_000 });
  await page.waitForTimeout(1500);
}

/** Let the real loop run (sails, smoke, foam) and then capture. */
async function settle(page, ms = 1800) { await page.waitForTimeout(ms); }
async function shot(page, name) { await page.screenshot({ path: `${OUT}/${name}.png` }); }

test('title', async ({ page }) => {
  await open(page, { guide: false });
  await settle(page, 3000);
  await shot(page, 'title');
  await page.evaluate(() => document.querySelector('[data-invite="later"]').click());
});

test('voyage noon broadside', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('voyage');
    window.__bh.weather('noon');
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9;
    const p = g.player; p.trimIndex = 2; p.sail.trim = 1; p.sail.speed = 9;
    const id = window.__bh.spawn('frigate', 95, -Math.PI / 2 + 0.1, { aggro: false });
    const e = window.__bh.enemy(id); e.think = () => null; e.heading = p.heading; e.sail.speed = 8;
  });
  await page.evaluate(() => window.__bh.advance(2));
  await page.evaluate(() => window.__bh.look(window.__bh._game.player.heading + Math.PI - 0.95, 0.16));
  await settle(page, 1200);
  await page.evaluate(() => window.__bh.press('KeyE'));
  await settle(page, 700);
  await shot(page, 'broadside');
});

test('midnight bioluminescence', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('voyage');
    window.__bh.weather('midnight');
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9;
    const p = g.player; p.trimIndex = 2; p.sail.trim = 1; p.sail.speed = 10;
    window.__bh.look(p.heading + Math.PI - 0.6, 0.3);
  });
  await page.evaluate(() => window.__bh.advance(3));
  await settle(page, 2500);
  await shot(page, 'midnight');
});

test('hurricane', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('voyage');
    window.__bh.weather('hurricane');
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9;
    const p = g.player; p.trimIndex = 1; p.sail.trim = 0.5; p.sail.speed = 8;
    window.__bh.look(p.heading + Math.PI - 1.2, 0.08);
  });
  await page.evaluate(() => window.__bh.advance(3));
  await settle(page, 2500);
  await shot(page, 'hurricane');
});

test('ghost galleon in the emerald fog', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('armada');
  });
  await page.evaluate(() => window.__bh.advance(9));
  await page.evaluate(() => {
    const g = window.__bh._game; const b = g.bossShip; const p = g.player;
    window.__bh.look(Math.atan2(p.x - b.x, p.z - b.z) + 0.35, 0.1);
  });
  await settle(page, 2500);
  await shot(page, 'armada');
});

test('kraken', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('voyage');
    window.__bh.weather('sunset');
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9; g.player.sail.speed = 2;
    window.__bh.kraken();
  });
  await page.evaluate(() => window.__bh.advance(5));
  await page.evaluate(() => window.__bh.look(window.__bh._game.player.heading + Math.PI - 0.7, 0.32));
  await settle(page, 2000);
  await shot(page, 'kraken');
});

test('gauntlet', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__bh.start('gauntlet'));
  await page.evaluate(() => window.__bh.advance(6));
  await page.evaluate(() => { const g = window.__bh._game; const p = g.player; window.__bh.look(Math.atan2(p.x - g.gauntlet.x, p.z - g.gauntlet.z) - 0.2, 0.45); });
  await settle(page, 2500);
  await shot(page, 'gauntlet');
});

test('shipwright', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__bh.give(1800));
  await page.click('#btn-title-yard');
  await settle(page, 2500);
  await shot(page, 'shipwright');
  await page.click('#tab-look');
  await page.click('[data-look="stain:crimson"]');
  await page.click('[data-look="sail:tar"]');
  await page.click('[data-look="figurehead:skull"]');
  await settle(page, 2500);
  await shot(page, 'livery');
});

test('guide and help', async ({ page }) => {
  await open(page, { guide: false });
  await page.click('[data-invite="start"]');
  await settle(page, 600);
  await shot(page, 'guide-title');
  await page.click('[data-coach="next"]');
  await page.click('[data-coach="next"]');
  await settle(page, 1500);
  await shot(page, 'guide-game');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+Slash');
  await settle(page, 600);
  await shot(page, 'help');
});

test('spyglass', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__bh.start('voyage');
    window.__bh.weather('noon');
    window.__bh.teleport(900, -900, 0.4);
    const g = window.__bh._game; g.voyage.spawnT = 1e9;
    const p = g.player;
    const id = window.__bh.spawn('frigate', 260, 0.0, { aggro: false });
    window.__bh.enemy(id).think = () => null;
    window.__bh.look(p.heading + Math.PI, 0.18);
    g.mouse.spy = true;
  });
  await settle(page, 2500);
  await shot(page, 'spyglass');
});

test('mobile title', async ({ page }) => {
  await open(page, { w: 390, h: 844 });
  await settle(page, 2500);
  await shot(page, 'mobile-title');
  await page.evaluate(() => window.__bh.start('voyage'));
  await settle(page, 2000);
  await shot(page, 'mobile-voyage');
});
