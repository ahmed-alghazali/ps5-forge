/**
 * FTP Client Tests
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { FTPClient, MockFTPServerImpl, createMockFTPServerWithFixtures } from '../server/services/ftp-client.js';

describe('FTPClient', () => {
  let mockServer: MockFTPServerImpl;
  let client: FTPClient;
  let tempDir: string;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(process.cwd(), 'ftp-test-'));
    mockServer = await createMockFTPServerWithFixtures();

    client = new FTPClient({
      host: '127.0.0.1',
      port: 21,
      mockServer
    });
  });

  after(async () => {
    await client.disconnect();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('should connect to mock server', async () => {
    await client.connect();
    assert.strictEqual(client.isConnected(), true);
  });

  test('should list root directory', async () => {
    const files = await client.listDirectory('/');

    assert.ok(files.length > 0);
    const payloadsDir = files.find(f => f.name === 'payloads');
    assert.ok(payloadsDir);
    assert.strictEqual(payloadsDir.isDirectory, true);
    assert.strictEqual(payloadsDir.path, '/payloads');
  });

  test('should list payloads directory', async () => {
    const files = await client.listDirectory('/payloads');

    assert.ok(files.length >= 5);
    const names = files.map(f => f.name).sort();
    assert.ok(names.includes('kstuff.bin'));
    assert.ok(names.includes('shadowmount-plus.bin'));
    assert.ok(names.includes('kraken-mount.bin'));
    assert.ok(names.includes('frame-gen.bin'));
    assert.ok(names.includes('fan-control.bin'));
  });

  test('should upload file and verify', async () => {
    const testContent = Buffer.from('Test upload content for FTP verification'.repeat(100));
    const localPath = path.join(tempDir, 'test-upload.bin');
    await fs.writeFile(localPath, testContent);

    const result = await client.uploadFile(localPath, '/payloads/test-upload.bin');

    assert.strictEqual(result.size, testContent.length);
    assert.strictEqual(result.verified, true);
    assert.ok(result.sha256.length === 64); // SHA256 hex length
    assert.ok(result.durationMs >= 0);
  });

  test('should download file and verify', async () => {
    const localPath = path.join(tempDir, 'downloaded-kstuff.bin');
    const result = await client.downloadFile('/payloads/kstuff.bin', localPath);

    assert.strictEqual(result.verified, true);
    assert.ok(result.size > 0);

    // Verify content matches
    const downloaded = await fs.readFile(localPath);
    const original = await fs.readFile(path.join(mockServer.getRootDir(), 'payloads/kstuff.bin'));
    assert.deepStrictEqual(downloaded, original);
  });

  test('should verify file with correct hash', async () => {
    const originalPath = path.join(mockServer.getRootDir(), 'payloads/kstuff.bin');
    const originalContent = await fs.readFile(originalPath);
    const expectedHash = crypto.createHash('sha256').update(originalContent).digest('hex');

    const verified = await client.verifyFile('/payloads/kstuff.bin', expectedHash);
    assert.strictEqual(verified, true);
  });

  test('should reject file with incorrect hash', async () => {
    const wrongHash = '0'.repeat(64);
    const verified = await client.verifyFile('/payloads/kstuff.bin', wrongHash);
    assert.strictEqual(verified, false);
  });

  test('should create directory', async () => {
    await client.createDirectory('/payloads/new-folder');
    const files = await client.listDirectory('/payloads');
    const newFolder = files.find(f => f.name === 'new-folder');
    assert.ok(newFolder);
    assert.strictEqual(newFolder.isDirectory, true);
  });

  test('should delete file', async () => {
    // First upload a file to delete
    const testContent = Buffer.from('To be deleted');
    const localPath = path.join(tempDir, 'to-delete.bin');
    await fs.writeFile(localPath, testContent);
    await client.uploadFile(localPath, '/payloads/to-delete.bin');

    // Verify it exists
    let files = await client.listDirectory('/payloads');
    assert.ok(files.find(f => f.name === 'to-delete.bin'));

    // Delete it
    await client.deleteFile('/payloads/to-delete.bin');

    // Verify it's gone
    files = await client.listDirectory('/payloads');
    assert.ok(!files.find(f => f.name === 'to-delete.bin'));
  });

  test('should handle nested directory operations', async () => {
    await client.createDirectory('/payloads/nested/deep');
    const files = await client.listDirectory('/payloads/nested');
    const deepDir = files.find(f => f.name === 'deep');
    assert.ok(deepDir);
    assert.strictEqual(deepDir.isDirectory, true);
  });

  test('should handle large file transfer', async () => {
    // Create a 10MB test file
    const largeContent = Buffer.alloc(10 * 1024 * 1024, 0xAB);
    const localPath = path.join(tempDir, 'large.bin');
    await fs.writeFile(localPath, largeContent);

    const result = await client.uploadFile(localPath, '/payloads/large.bin');

    assert.strictEqual(result.size, 10 * 1024 * 1024);
    assert.strictEqual(result.verified, true);

    // Download and verify
    const downloadPath = path.join(tempDir, 'large-downloaded.bin');
    const downloadResult = await client.downloadFile('/payloads/large.bin', downloadPath);
    assert.strictEqual(downloadResult.verified, true);

    const downloaded = await fs.readFile(downloadPath);
    assert.deepStrictEqual(downloaded, largeContent);
  });
});

describe('MockFTPServerImpl', () => {
  let server: MockFTPServerImpl;
  let tempDir: string;

  before(async () => {
    tempDir = await fs.mkdtemp(path.join(process.cwd(), 'mock-ftp-test-'));
  });

  after(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('should start and stop', async () => {
    server = new MockFTPServerImpl(path.join(tempDir, 'server-root'));
    await server.start();
    assert.ok(true); // If we get here, start succeeded
    await server.stop();
    assert.ok(true); // If we get here, stop succeeded
  });

  test('should serve pre-loaded files', async () => {
    const testFiles = new Map<string, Buffer>();
    testFiles.set('test/file1.txt', Buffer.from('Content 1'));
    testFiles.set('test/file2.bin', Buffer.from([0x01, 0x02, 0x03, 0x04]));
    testFiles.set('deep/nested/file.dat', Buffer.from('Deep content'));

    server = new MockFTPServerImpl(path.join(tempDir, 'server-root-2'));
    server.setFiles(testFiles);
    await server.start();

    // Files should exist in the mock root
    const rootDir = server.getRootDir();
    const file1 = await fs.readFile(path.join(rootDir, 'test/file1.txt'));
    assert.deepStrictEqual(file1, Buffer.from('Content 1'));

    const file2 = await fs.readFile(path.join(rootDir, 'test/file2.bin'));
    assert.deepStrictEqual(file2, Buffer.from([0x01, 0x02, 0x03, 0x04]));

    const deepFile = await fs.readFile(path.join(rootDir, 'deep/nested/file.dat'));
    assert.deepStrictEqual(deepFile, Buffer.from('Deep content'));

    await server.stop();
  });

  test('should allow adding/removing files', async () => {
    server = new MockFTPServerImpl(path.join(tempDir, 'server-root-3'));
    await server.start();

    server.addFile('dynamic/file.txt', Buffer.from('Dynamic content'));
    const file = await fs.readFile(path.join(server.getRootDir(), 'dynamic/file.txt'));
    assert.deepStrictEqual(file, Buffer.from('Dynamic content'));

    server.removeFile('dynamic/file.txt');
    try {
      await fs.readFile(path.join(server.getRootDir(), 'dynamic/file.txt'));
      assert.fail('File should have been removed');
    } catch {
      // Expected
    }

    await server.stop();
  });
});