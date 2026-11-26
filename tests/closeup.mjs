import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => {
  localStorage.setItem('bh.guide.seen', '1');
  localStorage.setItem('bh.profiles', JSON.stringify({ v: 1, active: 'cap-test', list: [{ id: 'cap-test', captain: 'Test', ship: 'Probe', crest: 'skull', save: { gold: 250, settings: { shanties: false } } }] }));
  sessionStorage.setItem('bh.session', 'cap-test');
});
await page.goto('http://localhost:5175/?nolock&seed=7');
await page.waitForFunction(() => !!window.__bh, null, { timeout: 120000 });
const shots = JSON.parse(process.argv[3]);
for (const s of shots) {
  await page.evaluate(s.js);
  await page.waitForTimeout(s.wait ?? 2500);
  await page.screenshot({ path: `${out}/${s.name}.png`, clip: s.clip });
}
console.log('errors', JSON.stringify(errs.slice(0, 5)));
await browser.close();
