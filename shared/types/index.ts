/**
 * Core type definitions for ps5-forge
 */

export interface ParamSFOEntry {
  key: string;
  type: 'string' | 'int32';
  value: string | number;
}

export interface ParamSFOData {
  entries: ParamSFOEntry[];
  raw?: Buffer;
}

export interface ParamSFOFile {
  path: string;
  data: ParamSFOData;
  backupPath?: string;
}

export interface HexDiff {
  offset: number;
  oldBytes: number[];
  newBytes: number[];
  description: string;
}

export interface ConsoleProfile {
  id: string;
  name: string;
  ip: string;
  payloadPort: number;
  ftpPort: number;
  payloadDirectory: string;
  username?: string;
  password?: string;
}

export interface PayloadChainStep {
  id: string;
  name: string;
  payloadPath: string;
  delayMs: number;
  enabled: boolean;
}

export interface PayloadChain {
  id: string;
  name: string;
  steps: PayloadChainStep[];
  consoleProfileId: string;
}

export interface DumpScanResult {
  path: string;
  titleId: string;
  title: string;
  appVer: string;
  systemVer: string;
  category: string;
  hasParamSFO: boolean;
  hasParamJSON: boolean;
  hasEbootBin: boolean;
  hasIcon0: boolean;
  hasPic0: boolean;
  hasPic1: boolean;
  hasSnd0: boolean;
  hasChangeInfo: boolean;
  hasPlaygoChunk: boolean;
  hasLicense: boolean;
  totalSize: number;
  fileCount: number;
  issues: string[];
  healthScore: number;
  healthBadge: 'healthy' | 'warning' | 'critical';
  isContainer: boolean;
  containerType?: '.ffpfsc' | 'pkg' | 'unpacked';
}

export interface FTPFile {
  name: string;
  size: number;
  isDirectory: boolean;
  modified: Date;
  path: string;
}

export interface FTPTransferResult {
  localPath: string;
  remotePath: string;
  size: number;
  sha256: string;
  verified: boolean;
  durationMs: number;
}

export interface PayloadExecutionLog {
  timestamp: Date;
  chainId: string;
  stepId: string;
  payloadName: string;
  status: 'pending' | 'running' | 'success' | 'failed' | 'skipped';
  durationMs?: number;
  error?: string;
  bytesSent?: number;
}

export interface SimulatorFixtures {
  payloads: {
    kstuff: Buffer;
    shadowMountPlus: Buffer;
    krakenMount: Buffer;
    frameGen: Buffer;
    fanControl: Buffer;
  };
  paramSFOs: {
    sampleGame: Buffer;
    sampleApp: Buffer;
  };
  dumpFolders: {
    healthyGame: string;
    warningGame: string;
    criticalGame: string;
  };
}

export interface AppConfig {
  server: {
    host: string;
    port: number;
  };
  simulator: {
    enabled: boolean;
    fixturesPath: string;
  };
  storage: {
    configPath: string;
    backupsPath: string;
  };
  consoleProfiles?: ConsoleProfile[];
  payloadChains?: PayloadChain[];
}

export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}