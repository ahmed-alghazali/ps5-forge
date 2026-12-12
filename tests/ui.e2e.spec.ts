/**
 * E2E UI Tests with Playwright
 */

import { test, expect } from '@playwright/test';

test.describe('ps5-forge Web UI', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:3000');
    await page.waitForLoadState('networkidle');
  });

  test('should load main page without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.waitForSelector('.header');
    await page.waitForSelector('.nav-tabs');

    // Filter out expected errors (like favicon)
    const realErrors = errors.filter(e => !e.includes('favicon') && !e.includes('chrome-extension'));
    expect(realErrors).toHaveLength(0);
  });

  test('should have correct header elements', async ({ page }) => {
    await expect(page.locator('.logo-text')).toHaveText('ps5-forge');
    await expect(page.locator('.logo-badge')).toHaveText('v1.0.0');

    // Check all nav tabs
    await expect(page.locator('.nav-tab')).toHaveCount(4);
    await expect(page.locator('.nav-tab').nth(0)).toHaveText('Payload Deck');
    await expect(page.locator('.nav-tab').nth(1)).toHaveText('Dump Inspector');
    await expect(page.locator('.nav-tab').nth(2)).toHaveText('SFO / Hex Editor');
    await expect(page.locator('.nav-tab').nth(3)).toHaveText('FTP Explorer');
  });

  test('should switch tabs correctly', async ({ page }) => {
    // Default tab is Payload Deck
    await expect(page.locator('#tab-payload')).toBeVisible();
    await expect(page.locator('#tab-dump')).toBeHidden();
    await expect(page.locator('#tab-sfo')).toBeHidden();
    await expect(page.locator('#tab-ftp')).toBeHidden();

    // Click Dump Inspector
    await page.click('.nav-tab[data-tab="dump"]');
    await expect(page.locator('#tab-dump')).toBeVisible();
    await expect(page.locator('#tab-payload')).toBeHidden();

    // Click SFO / Hex Editor
    await page.click('.nav-tab[data-tab="sfo"]');
    await expect(page.locator('#tab-sfo')).toBeVisible();

    // Click FTP Explorer
    await page.click('.nav-tab[data-tab="ftp"]');
    await expect(page.locator('#tab-ftp')).toBeVisible();

    // Back to Payload Deck
    await page.click('.nav-tab[data-tab="payload"]');
    await expect(page.locator('#tab-payload')).toBeVisible();
  });

  test('should have simulator toggle', async ({ page }) => {
    const toggle = page.locator('#simulatorToggle');
    await expect(toggle).toBeVisible();
    await expect(toggle.locator('span')).toContainText('Simulator');
    await expect(toggle.locator('.simulator-indicator')).toBeVisible();
  });

  test('should toggle simulator mode', async ({ page }) => {
    const toggle = page.locator('#simulatorToggle');
    const initialActive = await toggle.evaluate(el => el.classList.contains('active'));

    await toggle.click();
    await page.waitForTimeout(500);

    const afterClick = await toggle.evaluate(el => el.classList.contains('active'));
    expect(afterClick).not.toBe(initialActive);
  });

  test('should display status indicator', async ({ page }) => {
    await expect(page.locator('#statusDot')).toBeVisible();
    await expect(page.locator('#statusText')).toHaveText('Disconnected');
  });

  describe('Payload Deck', () => {
    test('should show empty state for console profiles', async ({ page }) => {
      await expect(page.locator('#consoleList .empty-state')).toBeVisible();
      await expect(page.locator('#consoleList .empty-state-title')).toHaveText('No Console Profiles');
    });

    test('should show empty state for chain builder', async ({ page }) => {
      await expect(page.locator('#chainSteps .empty-state')).toBeVisible();
      await expect(page.locator('#chainSteps .empty-state-title')).toHaveText('No Chain Loaded');
    });

    test('should show empty state for execution log', async ({ page }) => {
      await expect(page.locator('#executionLog .empty-state')).toBeVisible();
      await expect(page.locator('#executionLog .empty-state-title')).toHaveText('No Executions Yet');
    });

    test('should have quick send form', async ({ page }) => {
      await expect(page.locator('#quickPayloadFile')).toBeVisible();
      await expect(page.locator('#quickPayloadConsole')).toBeVisible();
      await expect(page.locator('#sendQuickPayloadBtn')).toBeVisible();
      await expect(page.locator('#quickPayloadDryRun')).toBeVisible();
    });
  });

  describe('Dump Inspector', () => {
    test('should have scan controls', async ({ page }) => {
      await page.click('.nav-tab[data-tab="dump"]');
      await expect(page.locator('#scanPathInput')).toBeVisible();
      await expect(page.locator('#scanSingleBtn')).toBeVisible();
      await expect(page.locator('#scanRootBtn')).toBeVisible();
      await expect(page.locator('#loadDemoDumpsBtn')).toBeVisible();
    });

    test('should load demo dumps', async ({ page }) => {
      await page.click('.nav-tab[data-tab="dump"]');
      await page.click('#loadDemoDumpsBtn');
      await page.waitForTimeout(2000);

      // Should show dump cards
      await expect(page.locator('.dump-card')).toHaveCount(3);

      // Check first card (healthy)
      const firstCard = page.locator('.dump-card').first();
      await expect(firstCard.locator('h3')).toContainText('God of War');
      await expect(firstCard.locator('.badge-healthy')).toBeVisible();
    });
  });

  describe('SFO / Hex Editor', () => {
    test('should have file input and load button', async ({ page }) => {
      await page.click('.nav-tab[data-tab="sfo"]');
      await expect(page.locator('#sfoFileInput')).toBeVisible();
      await expect(page.locator('#loadSfoBtn')).toBeVisible();
      await expect(page.locator('#createSampleSfoBtn')).toBeVisible();
    });

    test('should create sample SFO', async ({ page }) => {
      await page.click('.nav-tab[data-tab="sfo"]');
      await page.click('#createSampleSfoBtn');
      await page.waitForTimeout(1000);

      // Editor should appear
      await expect(page.locator('#sfoEditor')).toBeVisible();

      // Should have entries
      await expect(page.locator('.sfo-entry-row')).toHaveCountGreaterThan(5);
    });

    test('should show hex diff preview', async ({ page }) => {
      await page.click('.nav-tab[data-tab="sfo"]');
      await page.click('#createSampleSfoBtn');
      await page.waitForTimeout(1000);

      // Modify an entry
      const firstInput = page.locator('.sfo-entry-input').first();
      await firstInput.fill('Modified Title');

      // Click preview diff
      await page.click('#previewDiffBtn');
      await page.waitForTimeout(500);

      // Diff modal should appear
      await expect(page.locator('#diffModal')).toBeVisible();
      await expect(page.locator('#diffModalContent .hex-diff-line')).toHaveCountGreaterThan(0);
    });
  });

  describe('FTP Explorer', () => {
    test('should have connection controls', async ({ page }) => {
      await page.click('.nav-tab[data-tab="ftp"]');
      await expect(page.locator('#ftpProfileSelect')).toBeVisible();
      await expect(page.locator('#ftpMockMode')).toBeVisible();
      await expect(page.locator('#ftpConnectBtn')).toBeVisible();
    });

    test('should connect in mock mode', async ({ page }) => {
      await page.click('.nav-tab[data-tab="ftp"]');
      await page.check('#ftpMockMode');
      await page.click('#ftpConnectBtn');
      await page.waitForTimeout(2000);

      // Should show explorer
      await expect(page.locator('#ftpExplorer')).toBeVisible();

      // Should show remote files
      await expect(page.locator('#remoteFileList .ftp-file-item')).toHaveCountGreaterThan(0);
    });
  });

  test('should have profile creation modal', async ({ page }) => {
    await page.click('#addProfileBtn');
    await expect(page.locator('#profileModal')).toBeVisible();
    await expect(page.locator('#profileModal .modal-title')).toHaveText('Create Console Profile');
    await expect(page.locator('#profileForm')).toBeVisible();
  });

  test('should have chain loading modal', async ({ page }) => {
    await page.click('#loadChainBtn');
    await expect(page.locator('#chainModal')).toBeVisible();
    await expect(page.locator('#chainModal .modal-title')).toHaveText('Load Payload Chain');
  });
});

test.describe('API Endpoints', () => {
  test('health endpoint should respond', async ({ request }) => {
    const response = await request.get('http://localhost:3000/health');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.data.status).toBe('ok');
  });

  test('API info endpoint should respond', async ({ request }) => {
    const response = await request.get('http://localhost:3000/api');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.data.name).toBe('ps5-forge');
  });

  test('param-sfo known keys endpoint', async ({ request }) => {
    const response = await request.get('http://localhost:3000/api/param-sfo/known-keys');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(Array.isArray(data.data.keys)).toBe(true);
    expect(data.data.keys).toContain('TITLE');
    expect(data.data.keys).toContain('TITLE_ID');
  });

  test('config endpoint', async ({ request }) => {
    const response = await request.get('http://localhost:3000/api/config');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.data.config).toBeDefined();
  });

  test('payload profiles endpoint', async ({ request }) => {
    const response = await request.get('http://localhost:3000/api/payload/profiles');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(Array.isArray(data.data.profiles)).toBe(true);
  });

  test('payload chains endpoint', async ({ request }) => {
    const response = await request.get('http://localhost:3000/api/payload/chains');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(Array.isArray(data.data.chains)).toBe(true);
  });

  test('demo endpoints should work', async ({ request }) => {
    const dumpDemo = await request.get('http://localhost:3000/api/dump-scanner/demo');
    expect(dumpDemo.ok()).toBeTruthy();
    const dumpData = await dumpDemo.json();
    expect(dumpData.success).toBe(true);
    expect(Array.isArray(dumpData.data.results)).toBe(true);

    const payloadDemo = await request.get('http://localhost:3000/api/payload/demo');
    expect(payloadDemo.ok()).toBeTruthy();
    const payloadData = await payloadDemo.json();
    expect(payloadData.success).toBe(true);
    expect(Array.isArray(payloadData.data.chains)).toBe(true);
  });
});