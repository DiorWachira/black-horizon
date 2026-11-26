// Shared helpers for the e2e suites.
export const GAME_URL = '/?lowfx=1&seed=7&nolock';

export const TEST_CAPTAIN = { id: 'cap-test-e2e', captain: 'Tester', ship: 'The Probe', crest: 'skull' };

/**
 * Open the game. By default a test captain is already signed in for this tab
 * (so the logbook stays closed) and the guide is marked as seen.
 * save: optional save fields for the test captain. profile: false opens with an empty logbook.
 */
export async function openGame(page, { guideSeen = true, url = GAME_URL, save = null, profile = true, shanties = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(([seen, s, withProfile, cap, sing]) => {
    try {
      if (seen) localStorage.setItem('bh.guide.seen', '1');
      // Only seed on the first load of this page, so reload tests see real persistence.
      if (withProfile && !sessionStorage.getItem('bh.seeded')) {
        sessionStorage.setItem('bh.seeded', '1');
        const save = { gold: 250, ...(s || {}), settings: { volume: 0.8, music: 0.6, quality: 'high', shanties: sing, ...((s && s.settings) || {}) } };
        localStorage.setItem('bh.profiles', JSON.stringify({ v: 1, active: cap.id, list: [{ ...cap, save }] }));
        sessionStorage.setItem('bh.session', cap.id);
      }
    } catch { /* */ }
  }, [guideSeen, save, profile, TEST_CAPTAIN, shanties]);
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
