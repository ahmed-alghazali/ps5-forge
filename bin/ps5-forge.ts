#!/usr/bin/env node
/**
 * ps5-forge CLI
 * Command-line interface for PS5 Homebrew, Dump & Payload Workstation
 */

import { Command } from 'commander';
import { promises as fs } from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { ParamSFOParser, createSampleParamSFO } from '../server/services/param-sfo.js';
import { DumpScanner, formatBytes } from '../server/services/dump-scanner.js';
import { PayloadSender, MockPS5ListenerImpl, createSamplePayloads, createSampleChains } from '../server/services/payload-sender.js';
import { FTPClient, createMockFTPServerWithFixtures } from '../server/services/ftp-client.js';
import { ConfigStore, getConfigStore } from '../server/services/config-store.js';
import { SimulatorFixturesManager } from '../server/services/simulator.js';
import { ConsoleProfile, PayloadChain, PayloadChainStep, DumpScanResult } from '../shared/types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const program = new Command();

program
  .name('ps5-forge')
  .description('PS5 Homebrew, Dump & Payload Workstation')
  .version('1.0.0');

// Global options
program
  .option('-c, --config <path>', 'Config file path', '.ps5-forge.json')
  .option('-v, --verbose', 'Verbose output')
  .option('--simulator', 'Enable simulator mode')
  .hook('preAction', async (thisCommand) => {
    const opts = thisCommand.opts() as Record<string, string>;
    if (opts['config']) {
      process.env['PS5_FORGE_CONFIG'] = opts['config'];
    }
  });

// Server command
program
  .command('server')
  .description('Start the web UI server')
  .option('-p, --port <number>', 'Server port', '3000')
  .option('-h, --host <string>', 'Server host', '0.0.0.0')
  .action(async (options) => {
    const { start } = await import('../server/index.js');
    process.env['PORT'] = String(options.port);
    process.env['HOST'] = options.host;
    await start();
  });

// Param SFO commands
const sfoCmd = program
  .command('sfo')
  .description('Param SFO operations');

sfoCmd
  .command('inspect <file>')
  .description('Inspect param.sfo or param.json file')
  .option('-j, --json', 'Output as JSON')
  .action(async (file, options) => {
    const resolvedPath = path.resolve(file);
    const ext = path.extname(resolvedPath).toLowerCase();

    try {
      let data;
      if (ext === '.json') {
        const content = await fs.readFile(resolvedPath, 'utf-8');
        data = ParamSFOParser.fromJSON(JSON.parse(content));
      } else {
        const buffer = await fs.readFile(resolvedPath);
        data = ParamSFOParser.parse(buffer);
      }

      if (options.json) {
        console.log(JSON.stringify(ParamSFOParser.toJSON(data), null, 2));
      } else {
        console.log(`File: ${resolvedPath}`);
        console.log(`Entries: ${data.entries.length}`);
        console.log('');
        for (const entry of data.entries) {
          const typeStr = entry.type === 'string' ? 'STRING' : 'INT32';
          console.log(`  ${entry.key.padEnd(20)} [${typeStr}] = ${entry.value}`);
        }
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

sfoCmd
  .command('edit <file>')
  .description('Edit param.sfo or param.json values')
  .requiredOption('-s, --set <key=value>', 'Set key=value (can be used multiple times)')
  .option('-b, --backup', 'Create backup before editing', true)
  .action(async (file, options) => {
    const resolvedPath = path.resolve(file);
    const ext = path.extname(resolvedPath).toLowerCase();

    const entries: { key: string; value: string | number }[] = (options.set as string[]).map(s => {
      const parts = s.split('=');
      const key = parts[0] || '';
      const value = parts.slice(1).join('=');
      // Try to parse as number
      const numValue = Number(value);
      const finalValue: string | number = isNaN(numValue) ? value : numValue;
      return { key, value: finalValue };
    });

    try {
      let originalBuffer: Buffer;
      let originalData;

      if (ext === '.json') {
        const content = await fs.readFile(resolvedPath, 'utf-8');
        const json = JSON.parse(content);
        originalData = ParamSFOParser.fromJSON(json);
        originalBuffer = Buffer.from(content, 'utf-8');
      } else {
        originalBuffer = await fs.readFile(resolvedPath);
        originalData = ParamSFOParser.parse(originalBuffer);
      }

      // Validate entries
      for (const entry of entries) {
        const validation = ParamSFOParser.validateEntry(entry.key, entry.value);
        if (!validation.valid) {
          console.error(`Validation error for ${entry.key}: ${validation.error}`);
          process.exit(1);
        }
      }

      // Merge entries
      const mergedEntries = [...originalData.entries];
      for (const newEntry of entries) {
        const existingIndex = mergedEntries.findIndex(e => e.key === newEntry.key);
        if (existingIndex >= 0) {
          const existing = mergedEntries[existingIndex]!;
          mergedEntries[existingIndex] = {
            key: existing.key,
            type: existing.type,
            value: newEntry.value
          };
        } else {
          const entry = {
            key: newEntry.key,
            type: typeof newEntry.value === 'number' ? 'int32' : 'string',
            value: newEntry.value
          } satisfies { key: string; type: 'string' | 'int32'; value: string | number };
          mergedEntries.push(entry);
        }
      }

      const newData = { entries: mergedEntries };
      let newBuffer: Buffer;

      if (ext === '.json') {
        newBuffer = Buffer.from(JSON.stringify(ParamSFOParser.toJSON(newData), null, 2), 'utf-8');
      } else {
        newBuffer = ParamSFOParser.serialize(newData);
      }

      // Create backup
      if (options.backup) {
        const configStore = getConfigStore();
        const backupPath = await configStore.createBackup(resolvedPath, originalBuffer);
        console.log(`Backup created: ${backupPath}`);
      }

      // Write new file
      await fs.writeFile(resolvedPath, newBuffer);

      // Show diff
      const diffs = ParamSFOParser.generateHexDiff(originalBuffer, newBuffer);
      console.log(`\nFile updated: ${resolvedPath}`);
      console.log(`Changes: ${diffs.length} byte range(s) modified`);
      for (const diff of diffs) {
        console.log(`  Offset 0x${diff.offset.toString(16).padStart(8, '0')}: ${diff.oldBytes.length} byte(s)`);
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

sfoCmd
  .command('create-sample <output>')
  .description('Create a sample param.sfo file')
  .action(async (output) => {
    const resolvedPath = path.resolve(output);
    const buffer = createSampleParamSFO();
    await fs.writeFile(resolvedPath, buffer);
    console.log(`Sample param.sfo created: ${resolvedPath} (${buffer.length} bytes)`);
  });

// Dump scanner commands
const dumpCmd = program
  .command('dump')
  .description('Game dump operations');

dumpCmd
  .command('scan <path>')
  .description('Scan a game dump directory')
  .option('-j, --json', 'Output as JSON')
  .action(async (scanPath, options) => {
    const resolvedPath = path.resolve(scanPath);

    try {
      const result = await DumpScanner.scanDirectory(resolvedPath);

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`═══════════════════════════════════════`);
        console.log(`  ${result.title} (${result.titleId})`);
        console.log(`═══════════════════════════════════════`);
        console.log(`  Path:          ${result.path}`);
        console.log(`  App Version:   ${result.appVer}`);
        console.log(`  System Version:${result.systemVer}`);
        console.log(`  Category:      ${result.category}`);
        console.log(`  Size:          ${formatBytes(result.totalSize)} (${result.fileCount} files)`);
        console.log(`  Health Score:  ${result.healthScore}% [${result.healthBadge.toUpperCase()}]`);
        console.log(`  Container:     ${result.isContainer ? 'Yes (' + result.containerType + ')' : 'No'}`);
        console.log(`\n  Files:`);
        console.log(`    param.sfo:       ${result.hasParamSFO ? '✓' : '✗'}`);
        console.log(`    param.json:      ${result.hasParamJSON ? '✓' : '✗'}`);
        console.log(`    eboot.bin:       ${result.hasEbootBin ? '✓' : '✗'}`);
        console.log(`    icon0.png:       ${result.hasIcon0 ? '✓' : '✗'}`);
        console.log(`    pic0.png:        ${result.hasPic0 ? '✓' : '✗'}`);
        console.log(`    pic1.png:        ${result.hasPic1 ? '✓' : '✗'}`);
        console.log(`    snd0.at9:        ${result.hasSnd0 ? '✓' : '✗'}`);
        console.log(`    changeinfo.xml:  ${result.hasChangeInfo ? '✓' : '✗'}`);
        console.log(`    playgo-chunk:    ${result.hasPlaygoChunk ? '✓' : '✗'}`);
        console.log(`    license.dat:     ${result.hasLicense ? '✓' : '✗'}`);

        if (result.issues.length > 0) {
          console.log(`\n  Issues (${result.issues.length}):`);
          for (const issue of result.issues) {
            console.log(`    ⚠ ${issue}`);
          }
        }
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

dumpCmd
  .command('scan-root <path>')
  .description('Scan a root directory for multiple game dumps')
  .option('-j, --json', 'Output as JSON')
  .action(async (rootPath, options) => {
    const resolvedPath = path.resolve(rootPath);

    try {
      const results = await DumpScanner.scanDumpRoot(resolvedPath);

      if (options.json) {
        console.log(JSON.stringify(results, null, 2));
      } else {
        console.log(`Found ${results.length} game dump(s) in ${resolvedPath}\n`);
        for (const result of results) {
          const badge = result.healthBadge === 'healthy' ? '✓' : result.healthBadge === 'warning' ? '⚠' : '✗';
          console.log(`  ${badge} ${result.title} (${result.titleId}) - ${result.healthScore}% [${result.healthBadge.toUpperCase()}] - ${formatBytes(result.totalSize)}`);
          if (result.issues.length > 0) {
            for (const issue of result.issues.slice(0, 3)) {
              console.log(`      ⚠ ${issue}`);
            }
            if (result.issues.length > 3) {
              console.log(`      ... and ${result.issues.length - 3} more`);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

// Payload commands
const payloadCmd = program
  .command('payload')
  .description('Payload operations');

payloadCmd
  .command('send')
  .description('Send a payload to PS5')
  .requiredOption('-i, --ip <ip>', 'PS5 IP address')
  .requiredOption('-p, --port <port>', 'Payload port (9020/9021)', '9020')
  .requiredOption('-f, --file <path>', 'Payload file path')
  .option('--dry-run', 'Use mock listener for testing')
  .action(async (options) => {
    const payloadPath = path.resolve(options.file);
    const payloadBuffer = await fs.readFile(payloadPath);

    const sender = new PayloadSender({
      host: options.ip,
      port: parseInt(options.port, 10),
      dryRun: options.dryRun,
      mockListener: options.dryRun ? new MockPS5ListenerImpl() : undefined
    });

    try {
      console.log(`Connecting to ${options.ip}:${options.port}...`);
      await sender.connect();
      console.log('Connected. Sending payload...');

      const result = await sender.sendPayload(payloadBuffer);

      if (result.success) {
        console.log(`✓ Payload sent successfully (${result.bytesSent} bytes in ${result.durationMs}ms)`);
      } else {
        console.error(`✗ Payload send failed: ${result.error}`);
        process.exit(1);
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    } finally {
      await sender.disconnect();
    }
  });

payloadCmd
  .command('create-samples <output-dir>')
  .description('Create sample payload files for testing')
  .action(async (outputDir) => {
    const resolvedDir = path.resolve(outputDir);
    await fs.mkdir(resolvedDir, { recursive: true });

    const payloads = createSamplePayloads();
    for (const [name, buffer] of Object.entries(payloads)) {
      await fs.writeFile(path.join(resolvedDir, `${name}.bin`), buffer);
      console.log(`Created: ${name}.bin (${formatBytes(buffer.length)})`);
    }
    console.log(`\nSample payloads created in ${resolvedDir}`);
  });

// Chain commands
const chainCmd = program
  .command('chain')
  .description('Payload chain operations');

chainCmd
  .command('create')
  .description('Create a new payload chain interactively')
  .action(async () => {
    const configStore = getConfigStore();
    const profiles = await configStore.getConsoleProfiles();

    if (profiles.length === 0) {
      console.log('No console profiles found. Create one first with: ps5-forge profile create');
      process.exit(1);
    }

    console.log('Available profiles:');
    profiles.forEach((p, i) => console.log(`  ${i + 1}. ${p.name} (${p.ip}:${p.payloadPort})`));

    // This would need inquirer or similar for full interactivity
    console.log('\nUse the web UI or API to create chains with full interactivity.');
  });

chainCmd
  .command('list')
  .description('List all payload chains')
  .option('-j, --json', 'Output as JSON')
  .action(async (options) => {
    const configStore = getConfigStore();
    const chains = await configStore.getPayloadChains();

    if (options.json) {
      console.log(JSON.stringify(chains, null, 2));
    } else {
      for (const chain of chains) {
        console.log(`\n${chain.name} (${chain.id})`);
        console.log(`  Profile: ${chain.consoleProfileId}`);
        console.log(`  Steps: ${chain.steps.length}`);
        for (const step of chain.steps) {
          const status = step.enabled ? '✓' : '✗';
          console.log(`    ${status} ${step.name} (${step.payloadPath}) - delay: ${step.delayMs}ms`);
        }
      }
    }
  });

chainCmd
  .command('execute <chain-id>')
  .description('Execute a payload chain')
  .option('--dry-run', 'Use mock listener for testing')
  .action(async (chainId, options) => {
    const configStore = getConfigStore();
    const chain = await configStore.getPayloadChain(chainId);

    if (!chain) {
      console.error('Chain not found');
      process.exit(1);
    }

    const profile = await configStore.getConsoleProfile(chain.consoleProfileId);
    if (!profile) {
      console.error('Console profile not found');
      process.exit(1);
    }

    const sender = new PayloadSender({
      host: profile.ip,
      port: profile.payloadPort,
      dryRun: options.dryRun,
      mockListener: options.dryRun ? new MockPS5ListenerImpl() : undefined
    });

    const { PayloadChainExecutor } = await import('../server/services/payload-sender.js');
    const executor = new PayloadChainExecutor(sender);

    try {
      console.log(`Executing chain: ${chain.name}`);
      await sender.connect();
      const logs = await executor.executeChain(chain);
      await sender.disconnect();

      console.log('\nExecution complete:');
      for (const log of logs) {
        const icon = log.status === 'success' ? '✓' : log.status === 'failed' ? '✗' : log.status === 'skipped' ? '⊘' : '⟳';
        const duration = log.durationMs ? ` (${log.durationMs}ms)` : '';
        const bytes = log.bytesSent ? ` ${log.bytesSent} bytes` : '';
        console.log(`  ${icon} ${log.payloadName}${duration}${bytes}`);
        if (log.error) console.log(`      Error: ${log.error}`);
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    }
  });

// Profile commands
const profileCmd = program
  .command('profile')
  .description('Console profile management');

profileCmd
  .command('create')
  .description('Create a new console profile')
  .requiredOption('-n, --name <name>', 'Profile name')
  .requiredOption('-i, --ip <ip>', 'PS5 IP address')
  .requiredOption('-p, --payload-port <port>', 'Payload port', '9020')
  .requiredOption('-f, --ftp-port <port>', 'FTP port', '21')
  .requiredOption('-d, --payload-dir <path>', 'Payload directory on PS5')
  .option('-u, --username <username>', 'FTP username')
  .option('-w, --password <password>', 'FTP password')
  .action(async (options) => {
    const configStore = getConfigStore();

    const profile: ConsoleProfile = {
      id: `profile-${Date.now()}`,
      name: options.name,
      ip: options.ip,
      payloadPort: parseInt(options.payloadPort, 10),
      ftpPort: parseInt(options.ftpPort, 10),
      payloadDirectory: options.payloadDir,
      username: options.username,
      password: options.password
    };

    await configStore.addConsoleProfile(profile);
    console.log(`Profile created: ${profile.name} (${profile.id})`);
  });

profileCmd
  .command('list')
  .description('List all console profiles')
  .option('-j, --json', 'Output as JSON')
  .action(async (options) => {
    const configStore = getConfigStore();
    const profiles = await configStore.getConsoleProfiles();

    if (options.json) {
      console.log(JSON.stringify(profiles, null, 2));
    } else {
      for (const profile of profiles) {
        console.log(`\n${profile.name} (${profile.id})`);
        console.log(`  IP: ${profile.ip}`);
        console.log(`  Payload Port: ${profile.payloadPort}`);
        console.log(`  FTP Port: ${profile.ftpPort}`);
        console.log(`  Payload Dir: ${profile.payloadDirectory}`);
        if (profile.username) console.log(`  Username: ${profile.username}`);
      }
    }
  });

profileCmd
  .command('delete <id>')
  .description('Delete a console profile')
  .action(async (id) => {
    const configStore = getConfigStore();
    const deleted = await configStore.deleteConsoleProfile(id);
    if (deleted) {
      console.log(`Profile deleted: ${id}`);
    } else {
      console.error('Profile not found');
      process.exit(1);
    }
  });

// FTP commands
const ftpCmd = program
  .command('ftp')
  .description('FTP operations');

ftpCmd
  .command('connect')
  .description('Connect to PS5 FTP')
  .requiredOption('-i, --ip <ip>', 'PS5 IP address')
  .requiredOption('-p, --port <port>', 'FTP port', '21')
  .option('-u, --username <username>', 'FTP username')
  .option('-w, --password <password>', 'FTP password')
  .option('--mock', 'Use mock server for testing')
  .action(async (options) => {
    const client = new FTPClient({
      host: options.ip,
      port: parseInt(options.port, 10),
      username: options.username,
      password: options.password,
      mockServer: options.mock ? await createMockFTPServerWithFixtures() : undefined
    });

    try {
      console.log(`Connecting to FTP ${options.ip}:${options.port}...`);
      await client.connect();
      console.log('Connected!');

      const files = await client.listDirectory('/');
      console.log('\nDirectory listing:');
      for (const file of files) {
        const type = file.isDirectory ? 'DIR' : 'FILE';
        console.log(`  [${type}] ${file.name.padEnd(30)} ${formatBytes(file.size).padStart(10)} ${file.modified.toISOString()}`);
      }
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    } finally {
      await client.disconnect();
    }
  });

ftpCmd
  .command('upload')
  .description('Upload file to PS5 via FTP')
  .requiredOption('-i, --ip <ip>', 'PS5 IP address')
  .requiredOption('-p, --port <port>', 'FTP port', '21')
  .requiredOption('-l, --local <path>', 'Local file path')
  .requiredOption('-r, --remote <path>', 'Remote file path')
  .option('-u, --username <username>', 'FTP username')
  .option('-w, --password <password>', 'FTP password')
  .option('--mock', 'Use mock server for testing')
  .action(async (options) => {
    const client = new FTPClient({
      host: options.ip,
      port: parseInt(options.port, 10),
      username: options.username,
      password: options.password,
      mockServer: options.mock ? await createMockFTPServerWithFixtures() : undefined
    });

    try {
      await client.connect();
      console.log(`Uploading ${options.local} to ${options.remote}...`);

      const result = await client.uploadFile(path.resolve(options.local), options.remote);

      console.log(`✓ Upload complete: ${formatBytes(result.size)} in ${result.durationMs}ms`);
      console.log(`  SHA256: ${result.sha256}`);
      console.log(`  Verified: ${result.verified ? 'Yes' : 'No'}`);
    } catch (error) {
      console.error('Error:', error instanceof Error ? error.message : 'Unknown error');
      process.exit(1);
    } finally {
      await client.disconnect();
    }
  });

// Simulator command
program
  .command('simulator')
  .description('Simulator / Demo mode operations')
  .option('--init', 'Initialize simulator fixtures')
  .option('--list-dumps', 'List demo game dumps')
  .action(async (options) => {
    const configStore = getConfigStore();
    const config = await configStore.load();
    const simulatorManager = new SimulatorFixturesManager(config.simulator.fixturesPath);

    if (options.init) {
      await simulatorManager.initialize();
      console.log('Simulator fixtures initialized');
    }

    if (options.listDumps) {
      const results = await simulatorManager.getDumpScanResults();
      console.log('\nDemo Game Dumps:');
      for (const result of results) {
        const badge = result.healthBadge === 'healthy' ? '✓' : result.healthBadge === 'warning' ? '⚠' : '✗';
        console.log(`  ${badge} ${result.title} (${result.titleId}) - ${result.healthScore}% - ${formatBytes(result.totalSize)}`);
      }
    }
  });

// Parse arguments
program.parse(process.argv);

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}