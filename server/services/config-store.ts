/**
 * Local Configuration Store
 * Persists console profiles, payload chains, and app settings to .ps5-forge.json
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import { ConsoleProfile, PayloadChain, AppConfig } from '../../shared/types/index.js';

export class ConfigStore {
  private configPath: string;
  private backupsPath: string;
  private config: AppConfig;

  constructor(configPath?: string, backupsPath?: string) {
    this.configPath = configPath || path.join(process.cwd(), '.ps5-forge.json');
    this.backupsPath = backupsPath || path.join(process.cwd(), 'backups');
    this.config = this.getDefaultConfig();
  }

  private getDefaultConfig(): AppConfig {
    return {
      server: {
        host: '0.0.0.0',
        port: 3000
      },
      simulator: {
        enabled: true,
        fixturesPath: path.join(process.cwd(), 'fixtures')
      },
      storage: {
        configPath: this.configPath,
        backupsPath: this.backupsPath
      }
    };
  }

  async load(): Promise<AppConfig> {
    try {
      const content = await fs.readFile(this.configPath, 'utf-8');
      const loaded = JSON.parse(content);
      this.config = { ...this.getDefaultConfig(), ...loaded };
      return this.config;
    } catch {
      // Config doesn't exist, use defaults
      await this.save();
      return this.config;
    }
  }

  async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.configPath), { recursive: true });
    await fs.writeFile(this.configPath, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  getConfig(): AppConfig {
    return this.config;
  }

  async updateConfig(updates: Partial<AppConfig>): Promise<AppConfig> {
    this.config = { ...this.config, ...updates };
    await this.save();
    return this.config;
  }

  // Console Profiles
  async getConsoleProfiles(): Promise<ConsoleProfile[]> {
    return this.config.consoleProfiles || [];
  }

  async addConsoleProfile(profile: ConsoleProfile): Promise<ConsoleProfile[]> {
    const profiles = await this.getConsoleProfiles();
    profiles.push(profile);
    this.config.consoleProfiles = profiles;
    await this.save();
    return profiles;
  }

  async updateConsoleProfile(id: string, updates: Partial<ConsoleProfile>): Promise<ConsoleProfile | null> {
    const profiles = await this.getConsoleProfiles();
    const index = profiles.findIndex(p => p.id === id);
    if (index === -1) return null;

    profiles[index] = { ...profiles[index], ...updates } as ConsoleProfile;
    this.config.consoleProfiles = profiles;
    await this.save();
    return profiles[index];
  }

  async deleteConsoleProfile(id: string): Promise<boolean> {
    const profiles = await this.getConsoleProfiles();
    const filtered = profiles.filter(p => p.id !== id);
    if (filtered.length === profiles.length) return false;

    this.config.consoleProfiles = filtered;
    await this.save();
    return true;
  }

  async getConsoleProfile(id: string): Promise<ConsoleProfile | null> {
    const profiles = await this.getConsoleProfiles();
    const found = profiles.find(p => p.id === id);
    return found ?? null;
  }

  // Payload Chains
  async getPayloadChains(): Promise<PayloadChain[]> {
    return this.config.payloadChains || [];
  }

  async addPayloadChain(chain: PayloadChain): Promise<PayloadChain[]> {
    const chains = await this.getPayloadChains();
    chains.push(chain);
    this.config.payloadChains = chains;
    await this.save();
    return chains;
  }

  async updatePayloadChain(id: string, updates: Partial<PayloadChain>): Promise<PayloadChain | null> {
    const chains = await this.getPayloadChains();
    const index = chains.findIndex(c => c.id === id);
    if (index === -1) return null;

    chains[index] = { ...chains[index], ...updates } as PayloadChain;
    this.config.payloadChains = chains;
    await this.save();
    return chains[index];
  }

  async deletePayloadChain(id: string): Promise<boolean> {
    const chains = await this.getPayloadChains();
    const filtered = chains.filter(c => c.id !== id);
    if (filtered.length === chains.length) return false;

    this.config.payloadChains = filtered;
    await this.save();
    return true;
  }

  async getPayloadChain(id: string): Promise<PayloadChain | null> {
    const chains = await this.getPayloadChains();
    const found = chains.find(c => c.id === id);
    return found ?? null;
  }

  // Backup management
  async createBackup(filePath: string, content: Buffer): Promise<string> {
    await fs.mkdir(this.backupsPath, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = path.basename(filePath);
    const backupName = `${fileName}.${timestamp}.bak`;
    const backupPath = path.join(this.backupsPath, backupName);
    await fs.writeFile(backupPath, content);
    return backupPath;
  }

  async listBackups(filePath?: string): Promise<string[]> {
    try {
      const files = await fs.readdir(this.backupsPath);
      if (filePath) {
        const fileName = path.basename(filePath);
        return files.filter(f => f.startsWith(`${fileName}.`) && f.endsWith('.bak'));
      }
      return files.filter(f => f.endsWith('.bak'));
    } catch {
      return [];
    }
  }

  async restoreBackup(backupPath: string, targetPath: string): Promise<void> {
    const content = await fs.readFile(backupPath);
    await fs.writeFile(targetPath, content);
  }

  async deleteBackup(backupName: string): Promise<void> {
    const backupPath = path.join(this.backupsPath, backupName);
    await fs.rm(backupPath, { force: true });
  }
}

// Singleton instance
let configStoreInstance: ConfigStore | null = null;

export function getConfigStore(configPath?: string, backupsPath?: string): ConfigStore {
  if (!configStoreInstance) {
    configStoreInstance = new ConfigStore(configPath, backupsPath);
  }
  return configStoreInstance;
}

export function resetConfigStore(): void {
  configStoreInstance = null;
}