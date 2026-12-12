/**
 * Config Store Tests
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import * as path from 'path';
import { ConfigStore, getConfigStore, resetConfigStore } from '../server/services/config-store.js';
import { ConsoleProfile, PayloadChain, PayloadChainStep } from '../shared/types/index.js';

describe('ConfigStore', () => {
  let configStore: ConfigStore;
  let tempDir: string;
  let configPath: string;
  let backupsPath: string;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(process.cwd(), 'config-test-'));
    configPath = path.join(tempDir, '.ps5-forge.json');
    backupsPath = path.join(tempDir, 'backups');
    configStore = new ConfigStore(configPath, backupsPath);
  });

  after(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
    resetConfigStore();
  });

  test('should load default config when file does not exist', async () => {
    const config = await configStore.load();

    assert.ok(config.server);
    assert.ok(config.simulator);
    assert.ok(config.storage);
    assert.strictEqual(config.server.port, 3000);
    assert.strictEqual(config.simulator.enabled, true);
  });

  test('should save and load config', async () => {
    const updates = {
      server: { host: '127.0.0.1', port: 8080 },
      simulator: { enabled: false, fixturesPath: '/custom/path' }
    };

    await configStore.updateConfig(updates);
    const config = await configStore.load();

    assert.strictEqual(config.server.host, '127.0.0.1');
    assert.strictEqual(config.server.port, 8080);
    assert.strictEqual(config.simulator.enabled, false);
    assert.strictEqual(config.simulator.fixturesPath, '/custom/path');
  });

  test('should manage console profiles', async () => {
    const profile1: ConsoleProfile = {
      id: 'profile-1',
      name: 'PS5 Living Room',
      ip: '192.168.1.100',
      payloadPort: 9020,
      ftpPort: 21,
      payloadDirectory: '/user/home/payloads',
      username: 'ftpuser',
      password: 'ftppass'
    };

    const profile2: ConsoleProfile = {
      id: 'profile-2',
      name: 'PS5 Bedroom',
      ip: '192.168.1.101',
      payloadPort: 9021,
      ftpPort: 2121,
      payloadDirectory: '/user/home/payloads2'
    };

    // Add profiles
    await configStore.addConsoleProfile(profile1);
    await configStore.addConsoleProfile(profile2);

    const profiles = await configStore.getConsoleProfiles();
    assert.strictEqual(profiles.length, 2);

    // Get specific profile
    const retrieved = await configStore.getConsoleProfile('profile-1');
    assert.ok(retrieved);
    assert.strictEqual(retrieved.name, 'PS5 Living Room');
    assert.strictEqual(retrieved.ip, '192.168.1.100');
    assert.strictEqual(retrieved.username, 'ftpuser');

    // Update profile
    const updated = await configStore.updateConsoleProfile('profile-1', { name: 'PS5 Main', ip: '192.168.1.200' });
    assert.ok(updated);
    assert.strictEqual(updated.name, 'PS5 Main');
    assert.strictEqual(updated.ip, '192.168.1.200');

    // Verify update persisted
    const profilesAfterUpdate = await configStore.getConsoleProfiles();
    const mainProfile = profilesAfterUpdate.find(p => p.id === 'profile-1');
    assert.strictEqual(mainProfile?.name, 'PS5 Main');

    // Delete profile
    const deleted = await configStore.deleteConsoleProfile('profile-2');
    assert.strictEqual(deleted, true);

    const profilesAfterDelete = await configStore.getConsoleProfiles();
    assert.strictEqual(profilesAfterDelete.length, 1);
    assert.strictEqual(profilesAfterDelete[0].id, 'profile-1');

    // Delete non-existent
    const notDeleted = await configStore.deleteConsoleProfile('non-existent');
    assert.strictEqual(notDeleted, false);
  });

  test('should manage payload chains', async () => {
    const step1: PayloadChainStep = {
      id: 'step-1',
      name: 'kstuff',
      payloadPath: '/payloads/kstuff.bin',
      delayMs: 2500,
      enabled: true
    };

    const step2: PayloadChainStep = {
      id: 'step-2',
      name: 'ShadowMount+',
      payloadPath: '/payloads/shadowmount-plus.bin',
      delayMs: 1000,
      enabled: true
    };

    const chain1: PayloadChain = {
      id: 'chain-1',
      name: 'Jailbreak Chain',
      steps: [step1, step2],
      consoleProfileId: 'profile-1'
    };

    const chain2: PayloadChain = {
      id: 'chain-2',
      name: 'Minimal Chain',
      steps: [step1],
      consoleProfileId: 'profile-1'
    };

    // Add chains
    await configStore.addPayloadChain(chain1);
    await configStore.addPayloadChain(chain2);

    const chains = await configStore.getPayloadChains();
    assert.strictEqual(chains.length, 2);

    // Get specific chain
    const retrieved = await configStore.getPayloadChain('chain-1');
    assert.ok(retrieved);
    assert.strictEqual(retrieved.name, 'Jailbreak Chain');
    assert.strictEqual(retrieved.steps.length, 2);
    assert.strictEqual(retrieved.consoleProfileId, 'profile-1');

    // Update chain
    const updated = await configStore.updatePayloadChain('chain-1', { name: 'Full Jailbreak', steps: [step1] });
    assert.ok(updated);
    assert.strictEqual(updated.name, 'Full Jailbreak');
    assert.strictEqual(updated.steps.length, 1);

    // Delete chain
    const deleted = await configStore.deletePayloadChain('chain-2');
    assert.strictEqual(deleted, true);

    const chainsAfterDelete = await configStore.getPayloadChains();
    assert.strictEqual(chainsAfterDelete.length, 1);
  });

  test('should create and manage backups', async () => {
    const testFile = path.join(tempDir, 'test.sfo');
    const originalContent = Buffer.from('Original SFO content');
    await fs.writeFile(testFile, originalContent);

    // Create backup
    const backupPath = await configStore.createBackup(testFile, originalContent);
    assert.ok(backupPath.includes('.bak'));
    assert.ok(backupPath.includes('test.sfo'));

    // Verify backup exists
    const backups = await configStore.listBackups(testFile);
    assert.strictEqual(backups.length, 1);
    assert.ok(backups[0].includes('.bak'));

    // Modify original file
    const modifiedContent = Buffer.from('Modified SFO content');
    await fs.writeFile(testFile, modifiedContent);

    // Restore backup
    await configStore.restoreBackup(backupPath, testFile);

    // Verify restored
    const restored = await fs.readFile(testFile);
    assert.deepStrictEqual(restored, originalContent);

    // Delete backup
    await configStore.deleteBackup(backups[0]);
    const backupsAfterDelete = await configStore.listBackups(testFile);
    assert.strictEqual(backupsAfterDelete.length, 0);
  });

  test('should list all backups', async () => {
    const file1 = path.join(tempDir, 'file1.sfo');
    const file2 = path.join(tempDir, 'file2.sfo');
    await fs.writeFile(file1, Buffer.from('File 1'));
    await fs.writeFile(file2, Buffer.from('File 2'));

    await configStore.createBackup(file1, Buffer.from('File 1 backup 1'));
    await configStore.createBackup(file1, Buffer.from('File 1 backup 2'));
    await configStore.createBackup(file2, Buffer.from('File 2 backup 1'));

    const allBackups = await configStore.listBackups();
    assert.strictEqual(allBackups.length, 3);

    const file1Backups = await configStore.listBackups(file1);
    assert.strictEqual(file1Backups.length, 2);

    const file2Backups = await configStore.listBackups(file2);
    assert.strictEqual(file2Backups.length, 1);
  });
});

describe('ConfigStore Singleton', () => {
  let tempDir: string;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(process.cwd(), 'singleton-test-'));
    resetConfigStore();
  });

  after(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
    resetConfigStore();
  });

  test('should return same instance', () => {
    const store1 = getConfigStore();
    const store2 = getConfigStore();
    assert.strictEqual(store1, store2);
  });

  test('should reset instance', () => {
    const store1 = getConfigStore();
    resetConfigStore();
    const store2 = getConfigStore();
    assert.notStrictEqual(store1, store2);
  });
});