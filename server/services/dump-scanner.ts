/**
 * PS5 Game Dump & Container Scanner
 * Analyzes dump folders, .ffpfsc containers, and PKG metadata
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import { DumpScanResult } from '../../shared/types/index.js';
import { ParamSFOParser } from './param-sfo.js';

const REQUIRED_FILES = [
  'sce_sys/param.sfo',
  'sce_sys/param.json',
  'eboot.bin',
  'sce_sys/icon0.png',
  'sce_sys/pic0.png',
  'sce_sys/pic1.png',
  'sce_sys/snd0.at9',
  'sce_sys/changeinfo/changeinfo.xml',
  'sce_sys/playgo-chunk/chunk.dat',
  'sce_sys/license/license.dat'
];

const OPTIONAL_FILES = [
  'sce_sys/keystone',
  'sce_sys/np/npbind.dat',
  'sce_sys/np/nptitle.dat',
  'sce_sys/trophy/trophy00.trp'
];

export class DumpScanner {
  static async scanDirectory(dumpPath: string): Promise<DumpScanResult> {
    const stats = await fs.stat(dumpPath);
    if (!stats.isDirectory()) {
      throw new Error('Path is not a directory');
    }

    const titleId = path.basename(dumpPath);
    let paramSFOData: { entries: { key: string; value: string | number }[] } | null = null;
    let hasParamSFO = false;
    let hasParamJSON = false;

    // Check for param.sfo
    const paramSFOPath = path.join(dumpPath, 'sce_sys', 'param.sfo');
    try {
      const buffer = await fs.readFile(paramSFOPath);
      const parsed = ParamSFOParser.parse(buffer);
      paramSFOData = { entries: parsed.entries };
      hasParamSFO = true;
    } catch {
      // param.sfo not found or invalid
    }

    // Check for param.json
    const paramJSONPath = path.join(dumpPath, 'sce_sys', 'param.json');
    try {
      const content = await fs.readFile(paramJSONPath, 'utf-8');
      const json = JSON.parse(content);
      paramSFOData = { entries: Object.entries(json).map(([key, value]) => ({ key, value: value as string | number })) };
      hasParamJSON = true;
    } catch {
      // param.json not found or invalid
    }

    // Extract metadata
    const title = String(this.getEntryValue(paramSFOData, 'TITLE') || 'Unknown');
    const titleIdFromSFO = String(this.getEntryValue(paramSFOData, 'TITLE_ID') || '');
    const finalTitleId = titleIdFromSFO || path.basename(dumpPath);
    const appVer = String(this.getEntryValue(paramSFOData, 'APP_VER') || '0.00');
    const systemVer = String(this.getEntryValue(paramSFOData, 'SYSTEM_VER') || '0.00');
    const category = String(this.getEntryValue(paramSFOData, 'CATEGORY') || 'gd');
    const parentalLevel = Number(this.getEntryValue(paramSFOData, 'PARENTAL_LEVEL') || 1);

    // Check file existence
    const allFiles = [...REQUIRED_FILES, ...OPTIONAL_FILES];
    const fileChecks: Record<string, boolean> = {};
    for (const file of allFiles) {
      const fullPath = path.join(dumpPath, file);
      fileChecks[file] = await this.fileExists(fullPath);
    }

    // Calculate total size and file count
    let totalSize = 0;
    let fileCount = 0;
    try {
      const { size, count } = await this.calculateDirectorySize(dumpPath);
      totalSize = size;
      fileCount = count;
    } catch {
      // Ignore errors in size calculation
    }

    // Detect issues
    const issues: string[] = [];
    if (!hasParamSFO && !hasParamJSON) {
      issues.push('Missing both param.sfo and param.json');
    } else if (!hasParamSFO) {
      issues.push('Missing param.sfo (param.json present)');
    } else if (!hasParamJSON) {
      issues.push('Missing param.json (param.sfo present)');
    }

    if (!fileChecks['eboot.bin']) {
      issues.push('Missing eboot.bin (executable)');
    }
    if (!fileChecks['sce_sys/icon0.png']) {
      issues.push('Missing icon0.png');
    }
    if (!fileChecks['sce_sys/pic0.png']) {
      issues.push('Missing pic0.png (background)');
    }
    if (!fileChecks['sce_sys/pic1.png']) {
      issues.push('Missing pic1.png (foreground)');
    }
    if (!fileChecks['sce_sys/snd0.at9']) {
      issues.push('Missing snd0.at9 (sound)');
    }
    if (!fileChecks['sce_sys/changeinfo/changeinfo.xml']) {
      issues.push('Missing changeinfo.xml');
    }
    if (!fileChecks['sce_sys/playgo-chunk/chunk.dat']) {
      issues.push('Missing playgo-chunk data');
    }
    if (!fileChecks['sce_sys/license/license.dat']) {
      issues.push('Missing license.dat');
    }

    // Determine health
    const requiredPresent = REQUIRED_FILES.filter(f => fileChecks[f]).length;
    const requiredTotal = REQUIRED_FILES.length;
    const healthScore = Math.round((requiredPresent / requiredTotal) * 100);

    let healthBadge: 'healthy' | 'warning' | 'critical';
    if (healthScore >= 90) healthBadge = 'healthy';
    else if (healthScore >= 60) healthBadge = 'warning';
    else healthBadge = 'critical';

    // Detect container type
    const isContainer = titleId.endsWith('.ffpfsc') || titleId.endsWith('.pkg');
    let containerType: '.ffpfsc' | 'pkg' | 'unpacked' = 'unpacked';
    if (titleId.endsWith('.ffpfsc')) containerType = '.ffpfsc';
    else if (titleId.endsWith('.pkg')) containerType = 'pkg';

    return {
      path: dumpPath,
      titleId: finalTitleId,
      title,
      appVer,
      systemVer,
      category,
      hasParamSFO,
      hasParamJSON,
      hasEbootBin: !!fileChecks['eboot.bin'],
      hasIcon0: !!fileChecks['sce_sys/icon0.png'],
      hasPic0: !!fileChecks['sce_sys/pic0.png'],
      hasPic1: !!fileChecks['sce_sys/pic1.png'],
      hasSnd0: !!fileChecks['sce_sys/snd0.at9'],
      hasChangeInfo: !!fileChecks['sce_sys/changeinfo/changeinfo.xml'],
      hasPlaygoChunk: !!fileChecks['sce_sys/playgo-chunk/chunk.dat'],
      hasLicense: !!fileChecks['sce_sys/license/license.dat'],
      totalSize,
      fileCount,
      issues,
      healthScore,
      healthBadge,
      isContainer,
      containerType
    };
  }

  static async scanMultipleDirectories(paths: string[]): Promise<DumpScanResult[]> {
    const results: DumpScanResult[] = [];
    for (const p of paths) {
      try {
        const result = await this.scanDirectory(p);
        results.push(result);
      } catch (error) {
        results.push({
          path: p,
          titleId: path.basename(p),
          title: 'ERROR',
          appVer: '0.00',
          systemVer: '0.00',
          category: 'unknown',
          hasParamSFO: false,
          hasParamJSON: false,
          hasEbootBin: false,
          hasIcon0: false,
          hasPic0: false,
          hasPic1: false,
          hasSnd0: false,
          hasChangeInfo: false,
          hasPlaygoChunk: false,
          hasLicense: false,
          totalSize: 0,
          fileCount: 0,
          issues: [`Scan failed: ${error instanceof Error ? error.message : 'Unknown error'}`],
          healthScore: 0,
          healthBadge: 'critical',
          isContainer: false
        });
      }
    }
    return results;
  }

  static async scanDumpRoot(rootPath: string): Promise<DumpScanResult[]> {
    const entries = await fs.readdir(rootPath, { withFileTypes: true });
    const directories = entries
      .filter(e => e.isDirectory())
      .map(e => path.join(rootPath, e.name));
    return this.scanMultipleDirectories(directories);
  }

  private static getEntryValue(data: { entries: { key: string; value: string | number }[] } | null, key: string): string | number | null {
    if (!data) return null;
    const entry = data.entries.find(e => e.key === key);
    return entry ? entry.value : null;
  }

  private static async fileExists(filePath: string): Promise<boolean> {
    try {
      const stats = await fs.stat(filePath);
      return stats.isFile();
    } catch {
      return false;
    }
  }

  private static async calculateDirectorySize(dirPath: string): Promise<{ size: number; count: number }> {
    let totalSize = 0;
    let fileCount = 0;

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        const stats = await fs.stat(fullPath);
        totalSize += stats.size;
        fileCount++;
      } else if (entry.isDirectory()) {
        const { size, count } = await this.calculateDirectorySize(fullPath);
        totalSize += size;
        fileCount += count;
      }
    }

    return { size: totalSize, count: fileCount };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}