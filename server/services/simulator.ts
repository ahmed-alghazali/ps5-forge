/**
 * Simulator / Demo Mode Fixtures
 * Provides realistic PS5 sample data for testing without a live console
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import { SimulatorFixtures, DumpScanResult, PayloadExecutionLog } from '../../shared/types/index.js';
import { ParamSFOParser, createSampleParamSFO } from './param-sfo.js';
import { createSamplePayloads, createSampleChains } from './payload-sender.js';
import { DumpScanner } from './dump-scanner.js';

export class SimulatorFixturesManager {
  private fixturesPath: string;
  private fixtures: SimulatorFixtures | null = null;

  constructor(fixturesPath: string) {
    this.fixturesPath = fixturesPath;
  }

  async initialize(): Promise<SimulatorFixtures> {
    await fs.mkdir(this.fixturesPath, { recursive: true });
    await fs.mkdir(path.join(this.fixturesPath, 'payloads'), { recursive: true });
    await fs.mkdir(path.join(this.fixturesPath, 'dumps'), { recursive: true });
    await fs.mkdir(path.join(this.fixturesPath, 'dumps', 'healthy-game'), { recursive: true });
    await fs.mkdir(path.join(this.fixturesPath, 'dumps', 'warning-game'), { recursive: true });
    await fs.mkdir(path.join(this.fixturesPath, 'dumps', 'critical-game'), { recursive: true });

    // Create sample param.sfo files
    const sampleParamSFO = createSampleParamSFO();
    await fs.writeFile(path.join(this.fixturesPath, 'param-sfo-sample.bin'), sampleParamSFO);

    const sampleAppParamSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'Sample Homebrew App',
      TITLE_ID: 'CUSA99999',
      APP_VER: '2.50',
      SYSTEM_VER: '6.00',
      CATEGORY: 'ac',
      PARENTAL_LEVEL: 1
    }));
    await fs.writeFile(path.join(this.fixturesPath, 'param-sfo-app.bin'), sampleAppParamSFO);

    // Create sample payloads
    const payloads = createSamplePayloads();
    const payloadFileNames: Record<string, string> = {
      kstuff: 'kstuff',
      shadowMountPlus: 'shadowmount-plus',
      krakenMount: 'kraken-mount',
      frameGen: 'frame-gen',
      fanControl: 'fan-control'
    };
    for (const [name, buffer] of Object.entries(payloads)) {
      const fileName = payloadFileNames[name] || name.toLowerCase();
      await fs.writeFile(path.join(this.fixturesPath, 'payloads', `${fileName}.bin`), buffer);
    }

    // Create healthy game dump
    await this.createHealthyGameDump(path.join(this.fixturesPath, 'dumps', 'healthy-game'));

    // Create warning game dump (missing some files)
    await this.createWarningGameDump(path.join(this.fixturesPath, 'dumps', 'warning-game'));

    // Create critical game dump (missing many files)
    await this.createCriticalGameDump(path.join(this.fixturesPath, 'dumps', 'critical-game'));

    this.fixtures = {
      payloads,
      paramSFOs: {
        sampleGame: sampleParamSFO,
        sampleApp: sampleAppParamSFO
      },
      dumpFolders: {
        healthyGame: path.join(this.fixturesPath, 'dumps', 'healthy-game'),
        warningGame: path.join(this.fixturesPath, 'dumps', 'warning-game'),
        criticalGame: path.join(this.fixturesPath, 'dumps', 'critical-game')
      }
    };

    return this.fixtures;
  }

  private async createHealthyGameDump(dumpPath: string): Promise<void> {
    await fs.mkdir(path.join(dumpPath, 'sce_sys'), { recursive: true });
    await fs.mkdir(path.join(dumpPath, 'sce_sys', 'changeinfo'), { recursive: true });
    await fs.mkdir(path.join(dumpPath, 'sce_sys', 'playgo-chunk'), { recursive: true });
    await fs.mkdir(path.join(dumpPath, 'sce_sys', 'license'), { recursive: true });

    // param.sfo
    const paramSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'God of War Ragnarök',
      TITLE_ID: 'CUSA12345',
      APP_VER: '1.00',
      SYSTEM_VER: '5.00',
      CATEGORY: 'gd',
      PARENTAL_LEVEL: 3,
      REGION_DENY: 0,
      VERSION: '01.00',
      ATTRIBUTE: 0,
      CONTENT_ID: 'UP0000-CUSA12345_00-GAME000000000000',
      PRODUCT_CODE: 'CUSA12345',
      MASTER_DISC: '0',
      PARENTAL_LEVEL_2: 3
    }));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'param.sfo'), paramSFO);

    // param.json
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'param.json'), JSON.stringify({
      TITLE: 'God of War Ragnarök',
      TITLE_ID: 'CUSA12345',
      APP_VER: '1.00',
      SYSTEM_VER: '5.00',
      CATEGORY: 'gd',
      PARENTAL_LEVEL: 3
    }, null, 2));

    // eboot.bin (mock)
    await fs.writeFile(path.join(dumpPath, 'eboot.bin'), Buffer.alloc(50 * 1024 * 1024, 0x90)); // 50MB

    // Assets
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'icon0.png'), Buffer.from('PNG_MOCK_ICON'.repeat(1000)));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'pic0.png'), Buffer.from('PNG_MOCK_PIC0'.repeat(5000)));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'pic1.png'), Buffer.from('PNG_MOCK_PIC1'.repeat(5000)));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'snd0.at9'), Buffer.from('AT9_MOCK_AUDIO'.repeat(2000)));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'changeinfo', 'changeinfo.xml'), Buffer.from('<changeinfo><version>1.00</version></changeinfo>'));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'playgo-chunk', 'chunk.dat'), Buffer.alloc(100 * 1024 * 1024, 0x00)); // 100MB
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'license', 'license.dat'), Buffer.from('LICENSE_MOCK_DATA'.repeat(500)));
  }

  private async createWarningGameDump(dumpPath: string): Promise<void> {
    await fs.mkdir(path.join(dumpPath, 'sce_sys'), { recursive: true });
    await fs.mkdir(path.join(dumpPath, 'sce_sys', 'changeinfo'), { recursive: true });
    await fs.mkdir(path.join(dumpPath, 'sce_sys', 'playgo-chunk'), { recursive: true });

    // param.sfo only
    const paramSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'Spider-Man 2',
      TITLE_ID: 'CUSA67890',
      APP_VER: '1.05',
      SYSTEM_VER: '5.50',
      CATEGORY: 'gd',
      PARENTAL_LEVEL: 2
    }));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'param.sfo'), paramSFO);

    // eboot.bin
    await fs.writeFile(path.join(dumpPath, 'eboot.bin'), Buffer.alloc(45 * 1024 * 1024, 0x90));

    // Some assets missing
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'icon0.png'), Buffer.from('PNG_MOCK_ICON'.repeat(1000)));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'pic0.png'), Buffer.from('PNG_MOCK_PIC0'.repeat(5000)));
    // Missing pic1.png, snd0.at9
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'changeinfo', 'changeinfo.xml'), Buffer.from('<changeinfo><version>1.05</version></changeinfo>'));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'playgo-chunk', 'chunk.dat'), Buffer.alloc(80 * 1024 * 1024, 0x00));
    // Missing license.dat
  }

  private async createCriticalGameDump(dumpPath: string): Promise<void> {
    await fs.mkdir(path.join(dumpPath, 'sce_sys'), { recursive: true });

    // Only param.sfo, missing almost everything
    const paramSFO = ParamSFOParser.serialize(ParamSFOParser.fromJSON({
      TITLE: 'Corrupted Dump',
      TITLE_ID: 'CUSA00000',
      APP_VER: '0.00',
      SYSTEM_VER: '0.00',
      CATEGORY: 'gd',
      PARENTAL_LEVEL: 1
    }));
    await fs.writeFile(path.join(dumpPath, 'sce_sys', 'param.sfo'), paramSFO);

    // No eboot.bin, no assets, no license, etc.
  }

  getFixtures(): SimulatorFixtures | null {
    return this.fixtures;
  }

  async getDumpScanResults(): Promise<DumpScanResult[]> {
    if (!this.fixtures) await this.initialize();

    const results: DumpScanResult[] = [];
    for (const [name, dumpPath] of Object.entries(this.fixtures!.dumpFolders)) {
      try {
        const result = await DumpScanner.scanDirectory(dumpPath);
        results.push(result);
      } catch (error) {
        console.error(`Failed to scan ${name}:`, error);
      }
    }
    return results;
  }

  async getSamplePayloadExecutionLogs(): Promise<PayloadExecutionLog[]> {
    const chains = createSampleChains();
    const logs: PayloadExecutionLog[] = [];

    for (const chain of chains) {
      for (const step of chain.steps) {
        if (!step.enabled) continue;
        logs.push({
          timestamp: new Date(Date.now() - Math.random() * 10000),
          chainId: chain.id,
          stepId: step.id,
          payloadName: step.name,
          status: Math.random() > 0.1 ? 'success' : 'failed',
          durationMs: Math.floor(Math.random() * 500) + 100,
          bytesSent: Math.floor(Math.random() * 200000) + 50000,
          error: Math.random() > 0.1 ? undefined : 'Connection timeout'
        });
      }
    }

    return logs;
  }
}

export async function createSimulatorFixtures(fixturesPath: string): Promise<SimulatorFixtures> {
  const manager = new SimulatorFixturesManager(fixturesPath);
  return manager.initialize();
}