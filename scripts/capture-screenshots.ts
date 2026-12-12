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
    console.log(`[Browser Console ${msg.type()}] ${msg.text()}`);
  });
  
  page.on('pageerror', error => {
    console.log(`[Browser Page Error] ${error.message}`);
  });

  try {
    // Navigate to app
    console.log('🌐 Loading application...');
    await page.goto('http://localhost:3001', { waitUntil: 'domcontentloaded', timeout: 30000 });
    
    // Debug: check page content
    const content = await page.content();
    console.log(`[Debug] Page content length: ${content.length}`);
    
    // Wait for body first
    await page.waitForSelector('body', { timeout: 10000 });
    
    // Find header using more flexible selector
    const headerLocator = page.locator('header, .header, [class*="header"]').first();
    await headerLocator.waitFor({ state: 'visible', timeout: 10000 });
    console.log('[Debug] Header element is visible');
    
    await page.waitForTimeout(2000); // Let animations settle

    // Ensure simulator is enabled - wait for element and use flexible selector
    console.log('[Debug] Looking for simulator toggle...');
    
    // Debug: dump the header HTML
    const headerHTML = await page.locator('header, .header').first().innerHTML();
    console.log(`[Debug] Header HTML length: ${headerHTML.length}`);
    console.log(`[Debug] Header HTML: ${headerHTML.substring(0, 2000)}`);
    
    // Debug: list all buttons in header
    const headerButtons = await page.locator('header button, .header button, header * button, .header * button').all();
    console.log(`[Debug] Found ${headerButtons.length} buttons in header`);
    for (let i = 0; i < headerButtons.length; i++) {
      const text = await headerButtons[i].textContent();
      const id = await headerButtons[i].getAttribute('id');
      const className = await headerButtons[i].getAttribute('class');
      console.log(`  Button ${i}: id="${id}", class="${className}", text="${text?.trim()}"`);
    }
    
    // Also check for simulator toggle by text
    const simulatorToggle = page.locator('#simulatorToggle, button:has-text("Simulator")').first();
    const toggleExists = await simulatorToggle.count();
    console.log(`[Debug] Simulator toggle count: ${toggleExists}`);
    
    // Check all elements with id containing simulator
    const simElements = await page.locator('[id*="simulator"], [id*="Simulator"]').all();
    console.log(`[Debug] Found ${simElements.length} simulator-related elements`);
    
    await simulatorToggle.waitFor({ state: 'visible', timeout: 10000 });
    const isActive = await simulatorToggle.evaluate(el => el.classList.contains('active'));
    if (!isActive) {
      await simulatorToggle.click();
      await page.waitForTimeout(500);
    }
    console.log('[Debug] Simulator mode enabled');

    // 1. Payload Deck Screenshot
    console.log('📸 Capturing Payload Deck...');
    await page.waitForSelector('#tab-payload.active, .tab-panel.active', { timeout: 10000 });
    await page.waitForTimeout(500);

    // Load demo dumps to populate the UI
    console.log('[Debug] Clicking Dump tab...');
    await page.locator('.nav-tab[data-tab="dump"]').first().click();
    await page.waitForTimeout(500);
    console.log('[Debug] Clicking Load Demo Dumps...');
    await page.locator('#loadDemoDumpsBtn, button:has-text("Load Demo")').first().click();
    await page.waitForTimeout(3000);

    // Go back to payload tab
    console.log('[Debug] Going back to Payload tab...');
    await page.locator('.nav-tab[data-tab="payload"]').first().click();
    await page.waitForTimeout(500);

    // Skip chain loading - demo dumps should populate the UI
    console.log('[Debug] Skipping chain load, using demo data...');
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-payloads.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-payloads.png captured');

    // 2. SFO Editor Screenshot - just capture the tab view
    console.log('📸 Capturing SFO Editor...');
    await page.locator('.nav-tab[data-tab="sfo"]').first().click();
    await page.waitForTimeout(1000);
    
    // Force show the editor (it's hidden by default)
    await page.evaluate(() => {
      const editor = document.getElementById('sfoEditor');
      if (editor) editor.style.display = 'grid';
    });
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-sfo-editor.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-sfo-editor.png captured');

    // 3. Dump Inspector Screenshot
    console.log('📸 Capturing Dump Inspector...');
    await page.locator('.nav-tab[data-tab="dump"]').first().click();
    await page.waitForTimeout(1000);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-dump-inspector.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-dump-inspector.png captured');

    // 4. FTP Explorer Screenshot
    console.log('📸 Capturing FTP Explorer...');
    await page.locator('.nav-tab[data-tab="ftp"]').first().click();
    await page.waitForTimeout(1000);

    await page.screenshot({
      path: path.join(docsDir, 'screenshot-ftp-explorer.png'),
      fullPage: true
    });
    console.log('   ✅ screenshot-ftp-explorer.png captured');

    // 5. Full Dashboard Screenshot
    console.log('📸 Capturing Full Dashboard...');
    await page.locator('.nav-tab[data-tab="payload"]').first().click();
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