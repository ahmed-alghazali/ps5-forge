/**
 * Dump Scanner Tests
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import * as path from 'path';
import { DumpScanner } from '../server/services/dump-scanner.js';
import { ParamSFOParser, createSampleParamSFO } from '../server/services/param-sfo.js';

describe('DumpScanner', () => {
  let testDir: string;
  let healthyDump: string;
  let warningDump: string;
  let criticalDump: string;

  before(async () => {
    testDir = await fs.mkdtemp(path.join(process.cwd(), 'dump-test-'));

    // Create healthy dump
    healthyDump = path.join(testDir, 'healthy-game');
    await fs.mkdir(path.join(healthyDump, 'sce_sys'), { recursive: true });
    await fs.mkdir(path.join(healthyDump, 'sce_sys', 'changeinfo'), { recursive: true });
    await fs.mkdir(path.join(healthyDump, 'sce_sys', 'playgo-chunk'), { recursive: true });
    await fs.mkdir(path.join(healthyDump, 'sce_sys', 'license'), { recursive: true });

    const paramSFO = createSampleParamSFO();
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'param.sfo'), paramSFO);
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'param.json'), JSON.stringify({
      TITLE: 'Test Game', TITLE_ID: 'CUSA12345', APP_VER: '1.00', SYSTEM_VER: '5.00', CATEGORY: 'gd', PARENTAL_LEVEL: 3
    }, null, 2));
    await fs.writeFile(path.join(healthyDump, 'eboot.bin'), Buffer.alloc(1024 * 1024, 0x90));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'icon0.png'), Buffer.from('PNG'.repeat(100)));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'pic0.png'), Buffer.from('PNG'.repeat(500)));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'pic1.png'), Buffer.from('PNG'.repeat(500)));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'snd0.at9'), Buffer.from('AT9'.repeat(200)));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'changeinfo', 'changeinfo.xml'), Buffer.from('<changeinfo></changeinfo>'));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'playgo-chunk', 'chunk.dat'), Buffer.alloc(1024 * 1024, 0x00));
    await fs.writeFile(path.join(healthyDump, 'sce_sys', 'license', 'license.dat'), Buffer.from('LICENSE'.repeat(100)));

    // Create warning dump (missing some files)
    warningDump = path.join(testDir, 'warning-game');
    await fs.mkdir(path.join(warningDump, 'sce_sys'), { recursive: true });
    await fs.mkdir(path.join(warningDump, 'sce_sys', 'changeinfo'), { recursive: true });
    await fs.mkdir(path.join(warningDump, 'sce_sys', 'playgo-chunk'), { recursive: true });

    const warningParamSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'Warning Game', TITLE_ID: 'CUSA67890', APP_VER: '1.05', SYSTEM_VER: '5.50', CATEGORY: 'gd', PARENTAL_LEVEL: 2
    }));
    await fs.writeFile(path.join(warningDump, 'sce_sys', 'param.sfo'), warningParamSFO);
    await fs.writeFile(path.join(warningDump, 'eboot.bin'), Buffer.alloc(1024 * 1024, 0x90));
    await fs.writeFile(path.join(warningDump, 'sce_sys', 'icon0.png'), Buffer.from('PNG'.repeat(100)));
    await fs.writeFile(path.join(warningDump, 'sce_sys', 'pic0.png'), Buffer.from('PNG'.repeat(500)));
    // Missing pic1.png, snd0.at9
    await fs.writeFile(path.join(warningDump, 'sce_sys', 'changeinfo', 'changeinfo.xml'), Buffer.from('<changeinfo></changeinfo>'));
    await fs.writeFile(path.join(warningDump, 'sce_sys', 'playgo-chunk', 'chunk.dat'), Buffer.alloc(1024 * 1024, 0x00));
    // Missing license.dat

    // Create critical dump (missing most files)
    criticalDump = path.join(testDir, 'critical-game');
    await fs.mkdir(path.join(criticalDump, 'sce_sys'), { recursive: true });

    const criticalParamSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'Critical Game', TITLE_ID: 'CUSA00000', APP_VER: '0.00', SYSTEM_VER: '0.00', CATEGORY: 'gd', PARENTAL_LEVEL: 1
    }));
    await fs.writeFile(path.join(criticalDump, 'sce_sys', 'param.sfo'), criticalParamSFO);
    // No eboot.bin, no assets, no license, etc.
  });

  after(async () => {
    await fs.rm(testDir, { recursive: true, force: true });
  });

  test('should scan healthy dump and return healthy badge', async () => {
    const result = await DumpScanner.scanDirectory(healthyDump);

    assert.strictEqual(result.titleId, 'CUSA12345');
    assert.strictEqual(result.title, 'Test Game');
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
    assert.ok(result.healthScore >= 90);
    assert.strictEqual(result.issues.length, 0);
  });

  test('should scan warning dump and return warning badge', async () => {
    const result = await DumpScanner.scanDirectory(warningDump);

    assert.strictEqual(result.titleId, 'CUSA67890');
    assert.strictEqual(result.title, 'Warning Game');
    assert.strictEqual(result.hasParamSFO, true);
    assert.strictEqual(result.hasParamJSON, false);
    assert.strictEqual(result.hasEbootBin, true);
    assert.strictEqual(result.hasIcon0, true);
    assert.strictEqual(result.hasPic0, true);
    assert.strictEqual(result.hasPic1, false);
    assert.strictEqual(result.hasSnd0, false);
    assert.strictEqual(result.hasLicense, false);
    assert.strictEqual(result.healthBadge, 'warning');
    assert.ok(result.healthScore >= 60 && result.healthScore < 90);
    assert.ok(result.issues.length > 0);
    assert.ok(result.issues.some(i => i.includes('param.json')));
    assert.ok(result.issues.some(i => i.includes('pic1.png')));
    assert.ok(result.issues.some(i => i.includes('snd0.at9')));
    assert.ok(result.issues.some(i => i.includes('license.dat')));
  });

  test('should scan critical dump and return critical badge', async () => {
    const result = await DumpScanner.scanDirectory(criticalDump);

    assert.strictEqual(result.titleId, 'CUSA00000');
    assert.strictEqual(result.title, 'Critical Game');
    assert.strictEqual(result.hasParamSFO, true);
    assert.strictEqual(result.hasEbootBin, false);
    assert.strictEqual(result.hasIcon0, false);
    assert.strictEqual(result.healthBadge, 'critical');
    assert.ok(result.healthScore < 60);
    assert.ok(result.issues.length > 5);
  });

  test('should scan multiple directories', async () => {
    const results = await DumpScanner.scanMultipleDirectories([healthyDump, warningDump, criticalDump]);

    assert.strictEqual(results.length, 3);
    assert.strictEqual(results[0].healthBadge, 'healthy');
    assert.strictEqual(results[1].healthBadge, 'warning');
    assert.strictEqual(results[2].healthBadge, 'critical');
  });

  test('should scan root directory', async () => {
    const results = await DumpScanner.scanDumpRoot(testDir);

    assert.strictEqual(results.length, 3);
    const badges = results.map(r => r.healthBadge).sort();
    assert.deepStrictEqual(badges, ['critical', 'healthy', 'warning']);
  });

  test('should handle non-existent directory', async () => {
    await assert.rejects(
      DumpScanner.scanDirectory('/non/existent/path'),
      /ENOENT|not a directory/i
    );
  });

  test('should handle file instead of directory', async () => {
    const filePath = path.join(testDir, 'test.txt');
    await fs.writeFile(filePath, 'test');

    await assert.rejects(
      DumpScanner.scanDirectory(filePath),
      /not a directory/i
    );
  });

  test('formatBytes utility', async () => {
    // Access the internal formatBytes function
    // Since it's not exported, we'll test the scanner's output instead
    const result = await DumpScanner.scanDirectory(healthyDump);
    assert.ok(result.totalSize > 0);
    // The formatted size should be in the result somewhere
  });
});