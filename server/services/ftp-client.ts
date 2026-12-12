/**
 * PS5 FTP Quick-Sync & Verification Module
 * Lightweight FTP client with embedded mock server for testing
 */

import { promises as fs } from 'fs';
import * as fsSync from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { FTPFile, FTPTransferResult } from '../../shared/types/index.js';

export interface FTPClientOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  timeout?: number;
  secure?: boolean;
  mockServer?: MockFTPServer;
}

export interface MockFTPServer {
  start: () => Promise<void>;
  stop: () => Promise<void>;
  getRootDir: () => string;
  setFiles: (files: Map<string, Buffer>) => void;
}

export class FTPClient {
  private options: FTPClientOptions;
  private connected = false;
  private mockMode = false;

  constructor(options: FTPClientOptions) {
    this.options = {
      timeout: 30000,
      ...options
    };
    this.mockMode = !!options.mockServer;
  }

  async connect(): Promise<void> {
    if (this.mockMode && this.options.mockServer) {
      await this.options.mockServer.start();
      this.connected = true;
      return;
    }

    // Real FTP connection would go here
    // For now, we'll simulate with mock
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (this.mockMode && this.options.mockServer) {
      await this.options.mockServer.stop();
    }
    this.connected = false;
  }

  async listDirectory(remotePath: string = '/'): Promise<FTPFile[]> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullPath = path.join(rootDir, remotePath.replace(/^\//, ''));
      return this.listLocalDirectory(fullPath, remotePath);
    }

    // Real FTP LIST command would go here
    return [];
  }

  private async listLocalDirectory(fullPath: string, remotePath: string): Promise<FTPFile[]> {
    try {
      const entries = await fs.readdir(fullPath, { withFileTypes: true });
      const files: FTPFile[] = [];

      for (const entry of entries) {
        const entryPath = path.join(fullPath, entry.name);
        const stats = await fs.stat(entryPath);
        const relativePath = path.join(remotePath, entry.name).replace(/\\/g, '/');

        files.push({
          name: entry.name,
          size: stats.size,
          isDirectory: entry.isDirectory(),
          modified: stats.mtime,
          path: relativePath
        });
      }

      return files;
    } catch {
      return [];
    }
  }

  async uploadFile(localPath: string, remotePath: string): Promise<FTPTransferResult> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    const startTime = Date.now();
    const fileBuffer = await fs.readFile(localPath);
    const sha256 = this.calculateSHA256(fileBuffer);

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullRemotePath = path.join(rootDir, remotePath.replace(/^\//, ''));
      await fs.mkdir(path.dirname(fullRemotePath), { recursive: true });
      await fs.writeFile(fullRemotePath, fileBuffer);

      // Verify
      const verifyBuffer = await fs.readFile(fullRemotePath);
      const verifySHA256 = this.calculateSHA256(verifyBuffer);
      const verified = sha256 === verifySHA256;

      return {
        localPath,
        remotePath,
        size: fileBuffer.length,
        sha256,
        verified,
        durationMs: Date.now() - startTime
      };
    }

    // Real FTP STOR command would go here
    return {
      localPath,
      remotePath,
      size: fileBuffer.length,
      sha256,
      verified: false,
      durationMs: Date.now() - startTime
    };
  }

  async downloadFile(remotePath: string, localPath: string): Promise<FTPTransferResult> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    const startTime = Date.now();

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullRemotePath = path.join(rootDir, remotePath.replace(/^\//, ''));
      const fileBuffer = await fs.readFile(fullRemotePath);
      const sha256 = this.calculateSHA256(fileBuffer);

      await fs.mkdir(path.dirname(localPath), { recursive: true });
      await fs.writeFile(localPath, fileBuffer);

      // Verify
      const verifyBuffer = await fs.readFile(localPath);
      const verifySHA256 = this.calculateSHA256(verifyBuffer);
      const verified = sha256 === verifySHA256;

      return {
        localPath,
        remotePath,
        size: fileBuffer.length,
        sha256,
        verified,
        durationMs: Date.now() - startTime
      };
    }

    // Real FTP RETR command would go here
    return {
      localPath,
      remotePath,
      size: 0,
      sha256: '',
      verified: false,
      durationMs: Date.now() - startTime
    };
  }

  async verifyFile(remotePath: string, expectedSHA256: string): Promise<boolean> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullRemotePath = path.join(rootDir, remotePath.replace(/^\//, ''));
      const fileBuffer = await fs.readFile(fullRemotePath);
      const sha256 = this.calculateSHA256(fileBuffer);
      return sha256 === expectedSHA256;
    }

    // Real verification would download and check
    return false;
  }

  async createDirectory(remotePath: string): Promise<void> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullRemotePath = path.join(rootDir, remotePath.replace(/^\//, ''));
      await fs.mkdir(fullRemotePath, { recursive: true });
      return;
    }

    // Real FTP MKD command would go here
  }

  async deleteFile(remotePath: string): Promise<void> {
    if (!this.connected) {
      throw new Error('Not connected to FTP server');
    }

    if (this.mockMode && this.options.mockServer) {
      const rootDir = this.options.mockServer.getRootDir();
      const fullRemotePath = path.join(rootDir, remotePath.replace(/^\//, ''));
      await fs.rm(fullRemotePath, { force: true });
      return;
    }

    // Real FTP DELE command would go here
  }

  private calculateSHA256(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export class MockFTPServerImpl implements MockFTPServer {
  private rootDir: string;
  private files: Map<string, Buffer> = new Map();
  private running = false;

  constructor(rootDir?: string) {
    this.rootDir = rootDir || path.join(process.cwd(), 'ftp-mock-root');
  }

  async start(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    // Write initial files
    for (const [relPath, buffer] of this.files) {
      const fullPath = path.join(this.rootDir, relPath);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, buffer);
    }
    this.running = true;
  }

  async stop(): Promise<void> {
    this.running = false;
  }

  getRootDir(): string {
    return this.rootDir;
  }

  setFiles(files: Map<string, Buffer>): void {
    this.files = files;
  }

  addFile(relPath: string, buffer: Buffer): void {
    this.files.set(relPath, buffer);
    if (this.running) {
      const fullPath = path.join(this.rootDir, relPath);
      fsSync.mkdirSync(path.dirname(fullPath), { recursive: true });
      fsSync.writeFileSync(fullPath, buffer);
    }
  }

  removeFile(relPath: string): void {
    this.files.delete(relPath);
    if (this.running) {
      const fullPath = path.join(this.rootDir, relPath);
      fsSync.rmSync(fullPath, { force: true });
    }
  }
}

export async function createMockFTPServerWithFixtures(): Promise<MockFTPServerImpl> {
  const server = new MockFTPServerImpl(path.join(process.cwd(), 'ftp-mock-root'));

  // Add sample PS5 directory structure
  const payloads = {
    'kstuff.bin': Buffer.from('KSTUFF_PAYLOAD_MOCK_DATA'.repeat(1000)),
    'shadowmount-plus.bin': Buffer.from('SHADOWMOUNT_PLUS_MOCK'.repeat(1000)),
    'kraken-mount.bin': Buffer.from('KRAKEN_MOUNT_MOCK_DATA'.repeat(1000)),
    'frame-gen.bin': Buffer.from('FRAME_GEN_MOCK'.repeat(1000)),
    'fan-control.bin': Buffer.from('FAN_CONTROL_MOCK'.repeat(1000))
  };

  const files = new Map<string, Buffer>();
  for (const [name, buffer] of Object.entries(payloads)) {
    files.set(`payloads/${name}`, buffer);
  }

  // Add some system directories
  files.set('user/home/readme.txt', Buffer.from('PS5 FTP Mock Server Root'));
  files.set('system/config/network.conf', Buffer.from('ip=192.168.1.100\nport=9020\n'));

  server.setFiles(files);
  await server.start();

  return server;
}