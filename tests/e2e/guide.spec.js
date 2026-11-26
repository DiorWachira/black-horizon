import { test, expect } from '@playwright/test';
import { openGame, state } from './helpers.js';

test.describe('first-run guide and help', () => {
  test('invite → tour across title and voyage → Esc → never shown again', async ({ page }) => {
    const errors = await openGame(page, { guideSeen: false });
    const invite = page.locator('#guide-invite');
    await expect(invite).toBeVisible();
    await invite.locator('[data-invite="start"]').click();
    const card = page.locator('.coach__card');
    await expect(card).toBeVisible();
    await expect(page.locator('#coach-count')).toHaveText('Sighting 1 of 13');
    await expect(page.locator('#coach-title')).toContainText('lantern');
    // Keyboard: → advances, focus is inside the card.
    await expect(page.locator('[data-coach="next"]')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#coach-count')).toHaveText('Sighting 2 of 13');
    await page.locator('[data-coach="next"]').click();
    // The tour crosses into the voyage and waits for the wind rose.
    await expect(page.locator('#coach-count')).toHaveText('Sighting 3 of 13');
    await expect(page.locator('#coach-title')).toHaveText('Read the wind');
    await expect(page.locator('#hud')).toBeVisible();
    expect((await state(page)).phase).toBe('tour');
    // Back works, but not onto the title steps once at sea.
    await page.locator('[data-coach="next"]').click();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#coach-count')).toHaveText('Sighting 3 of 13');
    await page.keyboard.press('Escape');
    await expect(page.locator('#coach')).toBeHidden();
    expect((await state(page)).phase).toBe('play');
    await page.reload();
    await page.waitForFunction(() => !!window.__bh);
    await expect(page.locator('#guide-invite')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('"Not now" dismisses the invite for good', async ({ page }) => {
    await openGame(page, { guideSeen: false });
    await page.locator('[data-invite="later"]').click();
    await expect(page.locator('#guide-invite')).toBeHidden();
    await page.reload();
    await page.waitForFunction(() => !!window.__bh);
    await expect(page.locator('#guide-invite')).toBeHidden();
  });

  test('? opens the captain\'s book anywhere; it offers the tour', async ({ page }) => {
    await openGame(page);
    await page.keyboard.press('Shift+Slash');
    const help = page.locator('#help');
    await expect(help).toBeVisible();
    await expect(help).toContainText('In irons');
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
    await page.locator('#btn-sail').click();
    await page.locator('#btn-help').click();
    await expect(help).toBeVisible();
    await help.locator('[data-help="tour-screen"]').click();
    await expect(page.locator('#coach-count')).toHaveText('Sighting 1 of 11');
    await expect(page.locator('#coach-title')).toHaveText('Read the wind');
    await page.keyboard.press('Escape');
  });

  test('title lanterns are a keyboard radio group', async ({ page }) => {
    await openGame(page);
    await page.locator('#mode-voyage').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#mode-armada')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#mode-armada')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#mode-gauntlet')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#mode-voyage')).toHaveAttribute('aria-checked', 'true');
  });

  test('Escape pauses play and Resume returns to it; no horizontal overflow at 375 px', async ({ page }) => {
    await openGame(page);
    await page.locator('#btn-sail').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toBeVisible();
    expect((await state(page)).phase).toBe('paused');
    await page.locator('[data-pause="resume"]').click();
    expect((await state(page)).phase).toBe('play');
    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    expect(overflow).toBe(false);
  });
});
