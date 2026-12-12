/**
 * Simulator Fixtures Tests
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import * as path from 'path';
import { SimulatorFixturesManager, createSimulatorFixtures } from '../server/services/simulator.js';
import { DumpScanner } from '../server/services/dump-scanner.js';
import { createSamplePayloads, createSampleChains } from '../server/services/payload-sender.js';

describe('SimulatorFixturesManager', () => {
  let fixturesPath: string;
  let manager: SimulatorFixturesManager;

  before(async () => {
    fixturesPath = await fs.mkdtemp(path.join(process.cwd(), 'simulator-test-'));
    manager = new SimulatorFixturesManager(fixturesPath);
    await manager.initialize();
  });

  after(async () => {
    await fs.rm(fixturesPath, { recursive: true, force: true });
  });

  test('should initialize all fixture directories', async () => {
    const dirs = [
      'payloads',
      'dumps/healthy-game/sce_sys',
      'dumps/healthy-game/sce_sys/changeinfo',
      'dumps/healthy-game/sce_sys/playgo-chunk',
      'dumps/healthy-game/sce_sys/license',
      'dumps/warning-game/sce_sys',
      'dumps/warning-game/sce_sys/changeinfo',
      'dumps/warning-game/sce_sys/playgo-chunk',
      'dumps/critical-game/sce_sys'
    ];

    for (const dir of dirs) {
      const fullPath = path.join(fixturesPath, dir);
      const stats = await fs.stat(fullPath);
      assert.ok(stats.isDirectory(), `${dir} should exist`);
    }
  });

  test('should create sample param.sfo files', async () => {
    const sampleSFO = path.join(fixturesPath, 'param-sfo-sample.bin');
    const sampleAppSFO = path.join(fixturesPath, 'param-sfo-app.bin');

    const stats1 = await fs.stat(sampleSFO);
    const stats2 = await fs.stat(sampleAppSFO);

    assert.ok(stats1.isFile());
    assert.ok(stats2.isFile());
    assert.ok(stats1.size > 100);
    assert.ok(stats2.size > 100);
  });

  test('should create sample payloads with correct sizes', async () => {
    const payloads = createSamplePayloads();
    const expectedSizes = {
      'kstuff.bin': 64 * 1024,
      'shadowmount-plus.bin': 128 * 1024,
      'kraken-mount.bin': 256 * 1024,
      'frame-gen.bin': 32 * 1024,
      'fan-control.bin': 16 * 1024
    };

    for (const [name, expectedSize] of Object.entries(expectedSizes)) {
      const payloadPath = path.join(fixturesPath, 'payloads', name);
      const stats = await fs.stat(payloadPath);
      assert.strictEqual(stats.size, expectedSize, `${name} should be ${expectedSize} bytes`);
    }
  });

  test('should create healthy game dump with all files', async () => {
    const healthyDump = path.join(fixturesPath, 'dumps', 'healthy-game');
    const result = await DumpScanner.scanDirectory(healthyDump);

    assert.strictEqual(result.title, 'God of War Ragnarök');
    assert.strictEqual(result.titleId, 'CUSA12345');
    assert.strictEqual(result.hasParamSFO, true);
    assert.strictEqual(result.hasParamJSON, true);
    assert.strictEqual(result.hasEbootBin, true);
    assert.strictEqual(result.hasIcon0, true);
    assert.strictEqual(result.hasPic0, true);
    assert.strictEqual(result.hasPic1, true);
    assert.strictEqual(result.hasSnd0, true);
    assert.strictEqual(result.hasChangeInfo, true);
    assert.strictEqual(result.hasPlaygoChunk, true);
    assert.strictEqual(result.hasLicense, true);
    assert.strictEqual(result.healthBadge, 'healthy');
    assert.strictEqual(result.issues.length, 0);
    assert.ok(result.totalSize > 150 * 1024 * 1024); // >150MB
  });

  test('should create warning game dump with missing files', async () => {
    const warningDump = path.join(fixturesPath, 'dumps', 'warning-game');
    const result = await DumpScanner.scanDirectory(warningDump);

    assert.strictEqual(result.title, 'Spider-Man 2');
    assert.strictEqual(result.titleId, 'CUSA67890');
    assert.strictEqual(result.hasParamSFO, true);
    assert.strictEqual(result.hasParamJSON, false);
    assert.strictEqual(result.hasEbootBin, true);
    assert.strictEqual(result.hasIcon0, true);
    assert.strictEqual(result.hasPic0, true);
    assert.strictEqual(result.hasPic1, false);
    assert.strictEqual(result.hasSnd0, false);
    assert.strictEqual(result.hasLicense, false);
    assert.strictEqual(result.healthBadge, 'warning');
    assert.ok(result.issues.length >= 4);
    assert.ok(result.issues.some(i => i.includes('param.json')));
    assert.ok(result.issues.some(i => i.includes('pic1.png')));
    assert.ok(result.issues.some(i => i.includes('snd0.at9')));
    assert.ok(result.issues.some(i => i.includes('license.dat')));
  });

  test('should create critical game dump with minimal files', async () => {
    const criticalDump = path.join(fixturesPath, 'dumps', 'critical-game');
    const result = await DumpScanner.scanDirectory(criticalDump);

    assert.strictEqual(result.title, 'Corrupted Dump');
    assert.strictEqual(result.titleId, 'CUSA00000');
    assert.strictEqual(result.hasParamSFO, true);
    assert.strictEqual(result.hasEbootBin, false);
    assert.strictEqual(result.hasIcon0, false);
    assert.strictEqual(result.healthBadge, 'critical');
    assert.ok(result.issues.length >= 8);
  });

  test('should return dump scan results', async () => {
    const results = await manager.getDumpScanResults();

    assert.strictEqual(results.length, 3);
    const badges = results.map(r => r.healthBadge).sort();
    assert.deepStrictEqual(badges, ['critical', 'healthy', 'warning']);
  });

  test('should return sample payload execution logs', async () => {
    const logs = await manager.getSamplePayloadExecutionLogs();

    assert.ok(logs.length > 0);
    logs.forEach(log => {
      assert.ok(log.timestamp instanceof Date);
      assert.ok(log.chainId);
      assert.ok(log.stepId);
      assert.ok(log.payloadName);
      assert.ok(['success', 'failed'].includes(log.status));
      if (log.durationMs) assert.ok(log.durationMs > 0);
      if (log.bytesSent) assert.ok(log.bytesSent > 0);
    });
  });

  test('should have fixtures accessible', () => {
    const fixtures = manager.getFixtures();
    assert.ok(fixtures);
    assert.ok(fixtures.payloads);
    assert.ok(fixtures.paramSFOs);
    assert.ok(fixtures.dumpFolders);
    assert.strictEqual(typeof fixtures.dumpFolders.healthyGame, 'string');
    assert.strictEqual(typeof fixtures.dumpFolders.warningGame, 'string');
    assert.strictEqual(typeof fixtures.dumpFolders.criticalGame, 'string');
  });
});

describe('createSimulatorFixtures', () => {
  let fixturesPath: string;

  before(async () => {
    fixturesPath = await fs.mkdtemp(path.join(process.cwd(), 'create-fixture-test-'));
  });

  after(async () => {
    await fs.rm(fixturesPath, { recursive: true, force: true });
  });

  test('should create fixtures and return SimulatorFixtures object', async () => {
    const fixtures = await createSimulatorFixtures(fixturesPath);

    assert.ok(fixtures);
    assert.ok(fixtures.payloads);
    assert.ok(fixtures.paramSFOs);
    assert.ok(fixtures.dumpFolders);

    // Verify payloads have content
    for (const [name, buffer] of Object.entries(fixtures.payloads)) {
      assert.ok(buffer.length > 0, `${name} should have content`);
    }

    // Verify param SFOs
    assert.ok(fixtures.paramSFOs.sampleGame.length > 0);
    assert.ok(fixtures.paramSFOs.sampleApp.length > 0);

    // Verify dump folders exist
    for (const [name, folder] of Object.entries(fixtures.dumpFolders)) {
      const stats = await fs.stat(folder);
      assert.ok(stats.isDirectory(), `${name} folder should exist`);
    }
  });
});