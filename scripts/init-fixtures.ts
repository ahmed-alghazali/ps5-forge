#!/usr/bin/env tsx
/**
 * Initialize Simulator Fixtures
 * Creates all demo data for testing without a live PS5
 */

import { createSimulatorFixtures } from '../server/services/simulator.js';
import { promises as fs } from 'fs';
import * as path from 'path';

async function main() {
  const fixturesPath = path.join(process.cwd(), 'fixtures');

  console.log('🔧 Initializing simulator fixtures...');
  console.log(`📁 Fixtures path: ${fixturesPath}`);

  try {
    const fixtures = await createSimulatorFixtures(fixturesPath);

    console.log('\n✅ Fixtures initialized successfully!');
    console.log('\n📦 Created payloads:');
    for (const [name, buffer] of Object.entries(fixtures.payloads)) {
      const sizeKB = (buffer.length / 1024).toFixed(1);
      console.log(`   ${name}: ${sizeKB} KB`);
    }

    console.log('\n📄 Created param.sfo files:');
    console.log(`   sample.sfo: ${(fixtures.paramSFOs.sampleGame.length / 1024).toFixed(1)} KB`);
    console.log(`   sample-app.sfo: ${(fixtures.paramSFOs.sampleApp.length / 1024).toFixed(1)} KB`);

    console.log('\n🎮 Created demo game dumps:');
    for (const [name, folder] of Object.entries(fixtures.dumpFolders)) {
      const stats = await fs.stat(folder);
      console.log(`   ${name}: ${folder}`);
    }

    // Verify dumps
    console.log('\n🔍 Verifying dump structures...');
    for (const [name, folder] of Object.entries(fixtures.dumpFolders)) {
      const files = await fs.readdir(folder, { recursive: true });
      console.log(`   ${name}: ${files.length} files`);
    }

    console.log('\n🎉 All fixtures ready for testing!');

  } catch (error) {
    console.error('❌ Failed to initialize fixtures:', error);
    process.exit(1);
  }
}

main();