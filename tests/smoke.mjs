// Quick headless smoke check: node tests/smoke.mjs [baseUrl] [outDir]
// Loads the game, creates a captain through the logbook, starts a voyage,
// and reports console errors and WebGL warnings. Saves a screenshot.
import { chromium } from '@playwright/test';

const base = process.argv[2] || 'http://localhost:5175';
const out = process.argv[3] || 'test-results';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], warnings = [], compositor = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  // SwiftShader's compositor logs 'GPU stall due to ReadPixels' when it copies any WebGL canvas
  // to the screen; the game never calls readPixels, so those are counted separately.
  if (m.type() === 'warning' && /WebGL|GL_|THREE/.test(m.text())) (/GPU stall due to ReadPixels/.test(m.text()) ? compositor : warnings).push(m.text());
});
await page.goto(`${base}/?nolock&seed=7${process.env.LOWFX ? '&lowfx=1' : ''}`);
await page.waitForFunction(() => !!window.__bh, null, { timeout: 120000 });
await page.waitForSelector('#logbook[open]');
await page.fill('#lb-captain', 'Smoke Test');
await page.fill('#lb-ship', 'The Verifier');
await page.click('#lb-form button[type=submit]');
await page.evaluate(() => { localStorage.setItem('bh.guide.seen', '1'); document.querySelector('#guide-invite').hidden = true; });
await page.evaluate(() => { window.__bh.start('voyage'); window.__bh.weather('noon'); window.__bh.teleport(900, -900, 0.4); const g = window.__bh._game; g.voyage.spawnT = 1e9; g.player.trimIndex = 2; g.player.sail.trim = 1; g.player.sail.speed = 8; window.__bh.look(g.player.heading + Math.PI - 0.7, 0.18); });
await page.waitForTimeout(4000);
if (!process.env.NOSHOT) await page.screenshot({ path: `${out}/smoke-voyage.png` });
const s = await page.evaluate(() => window.__bh.state());
console.log(JSON.stringify({ captain: s.captain, crew: s.crew, phase: s.phase, cam: s.cam, shanty: s.shanty }));
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 8)));
console.log('WARNINGS', warnings.length, JSON.stringify(warnings.slice(0, 8)));
console.log('COMPOSITOR READBACK NOTICES (SwiftShader, not game code)', compositor.length);
await browser.close();
