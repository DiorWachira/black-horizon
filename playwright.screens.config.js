// @ts-check
// Screenshot capture for the README and the design review. Run on its own,
// never alongside the e2e suite (CPU contention makes both flaky).
import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

export default defineConfig({
  ...base,
  testDir: './tests/screens',
  timeout: 600_000,
});
