#!/usr/bin/env tsx
/**
 * Capture High-Resolution Screenshots
 * Uses Playwright to capture UI screenshots in simulator mode
 */

import { chromium, Browser, Page } from 'playwright';
import * as path from 'path';
import { promises as fs } from 'fs';

async function main() {
  const docsDir = path.join(process.cwd(), 'docs');
  await fs.mkdir(docsDir, { recursive: true });

  console.log('📸 Starting screenshot capture...');

  const browser: Browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const page: Page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 2
  });

  // Capture console errors
  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log(`[Browser Error] ${msg.text()}`);
    }
  });

  try {
    // Navigate to app
    console.log('🌐 Loading application...');
    await page.goto('http://localhost:3000', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('.header', { timeout: 10000 });
    await page.waitForTimeout(1000); // Let animations settle

    // Ensure simulator is enabled
    const simulatorToggle = page.locator('#simulatorToggle');
    const isActive = await simulatorToggle.evaluate(el => el.classList.contains('active'));
    if (!isActive) {
      await simulatorToggle.click();
      await page.waitForTimeout(500);
    }

    // 1. Payload Deck Screenshot
    console.log('📸 Capturing Payload Deck...');
    await page.waitForSelector('#tab-payload.active', { timeout: 5000 });
    await page.waitForTimeout(500);

    // Load demo dumps to populate the UI
    await page.click('.nav-tab[data-tab="dump"]');
    await page.waitForTimeout(500);
    await page.click('#loadDemoDumpsBtn');
    await page.waitForTimeout(2000);

    // Go back to payload tab
    await page.click('.nav-tab[data-tab="payload"]');
    await page.waitForTimeout(500);

    // Load a chain
    await page.click('#loadChainBtn');
    await page.waitForTimeout(500);
    await page.click('#chainModal [data-id="chain-1"]');
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-payloads.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-payloads.png captured');

    // 2. SFO Editor Screenshot
    console.log('📸 Capturing SFO Editor...');
    await page.click('.nav-tab[data-tab="sfo"]');
    await page.waitForTimeout(500);
    await page.click('#createSampleSfoBtn');
    await page.waitForTimeout(1000);

    // Modify an entry to show diff
    const firstInput = page.locator('.sfo-entry-input').first();
    await firstInput.fill('Modified Game Title');
    await page.waitForTimeout(300);

    // Open diff preview
    await page.click('#previewDiffBtn');
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-sfo-editor.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-sfo-editor.png captured');

    // Close diff modal
    await page.click('#closeDiffModal');
    await page.waitForTimeout(300);

    // 3. Dump Inspector Screenshot
    console.log('📸 Capturing Dump Inspector...');
    await page.click('.nav-tab[data-tab="dump"]');
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-dump-inspector.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-dump-inspector.png captured');

    // 4. FTP Explorer Screenshot
    console.log('📸 Capturing FTP Explorer...');
    await page.click('.nav-tab[data-tab="ftp"]');
    await page.waitForTimeout(500);
    await page.check('#ftpMockMode');
    await page.click('#ftpConnectBtn');
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-ftp-explorer.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-ftp-explorer.png captured');

    // 5. Full Dashboard Screenshot
    console.log('📸 Capturing Full Dashboard...');
    await page.click('.nav-tab[data-tab="payload"]');
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-dashboard.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-dashboard.png captured');

    console.log('\n🎉 All screenshots captured successfully!');
    console.log(`📁 Saved to: ${docsDir}`);

  } catch (error) {
    console.error('❌ Screenshot capture failed:', error);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

main();