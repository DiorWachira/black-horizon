// Shared helpers for the e2e suites.
export const GAME_URL = '/?lowfx=1&seed=7&nolock';

/** Open the game, with the guide marked as seen (every suite except the guide's own). */
export async function openGame(page, { guideSeen = true, url = GAME_URL, save = null } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(([seen, s]) => {
    try {
      if (seen) localStorage.setItem('bh.guide.seen', '1');
      if (s) localStorage.setItem('bh.save', JSON.stringify(s));
    } catch { /* */ }
  }, [guideSeen, save]);
  await page.goto(url);
  await page.waitForFunction(() => !!window.__bh, null, { timeout: 120_000 });
  return errors;
}

export const state = (page) => page.evaluate(() => window.__bh.state());
export const advance = (page, s) => page.evaluate((x) => window.__bh.advance(x), s);
export const press = (page, code) => page.evaluate((c) => window.__bh.press(c), code);
export const start = (page, mode) => page.evaluate((m) => window.__bh.start(m), mode);

/** Put the player in calm open water with no other ships about. */
export async function clearSea(page) {
  await page.evaluate(() => {
    const g = window.__bh._game;
    for (const e of g.enemies) e.dispose();
    g.enemies.length = 0;
    g.voyage && (g.voyage.spawnT = 1e9);
    if (g.bounty?.ship) g.bounty = null;
    window.__bh.teleport(900, -900, 0.4);
    window.__bh.weather('noon');
  });
}
