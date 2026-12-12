/**
 * Dump Scanner API Routes
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { promises as fs } from 'fs';
import * as path from 'path';
import { DumpScanner, formatBytes } from '../services/dump-scanner.js';
import { SimulatorFixturesManager } from '../services/simulator.js';
import { APIResponse } from '../../shared/types/index.js';

interface ScanDirectoryRequest {
  path: string;
}

interface ScanMultipleRequest {
  paths: string[];
}

interface ScanRootRequest {
  rootPath: string;
}

let simulatorManager: SimulatorFixturesManager | null = null;

export async function dumpScannerRoutes(fastify: FastifyInstance): Promise<void> {
  // Scan single directory
  fastify.post<{ Body: ScanDirectoryRequest }>('/api/dump-scanner/scan', async (
    request: FastifyRequest<{ Body: ScanDirectoryRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { path: scanPath } = request.body;
      if (!scanPath) {
        return reply.code(400).send({ success: false, error: 'path is required' });
      }

      const resolvedPath = path.resolve(scanPath);
      const stats = await fs.stat(resolvedPath);
      if (!stats.isDirectory()) {
        return reply.code(400).send({ success: false, error: 'Path is not a directory' });
      }

      const result = await DumpScanner.scanDirectory(resolvedPath);

      return reply.send({
        success: true,
        data: { result }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Scan multiple directories
  fastify.post<{ Body: ScanMultipleRequest }>('/api/dump-scanner/scan-multiple', async (
    request: FastifyRequest<{ Body: ScanMultipleRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { paths } = request.body;
      if (!paths || !Array.isArray(paths)) {
        return reply.code(400).send({ success: false, error: 'paths array is required' });
      }

      const resolvedPaths = paths.map(p => path.resolve(p));
      const results = await DumpScanner.scanMultipleDirectories(resolvedPaths);

      return reply.send({
        success: true,
        data: { results }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Scan root directory for game dumps
  fastify.post<{ Body: ScanRootRequest }>('/api/dump-scanner/scan-root', async (
    request: FastifyRequest<{ Body: ScanRootRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { rootPath } = request.body;
      if (!rootPath) {
        return reply.code(400).send({ success: false, error: 'rootPath is required' });
      }

      const resolvedPath = path.resolve(rootPath);
      const stats = await fs.stat(resolvedPath);
      if (!stats.isDirectory()) {
        return reply.code(400).send({ success: false, error: 'Path is not a directory' });
      }

      const results = await DumpScanner.scanDumpRoot(resolvedPath);

      return reply.send({
        success: true,
        data: { results }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get simulator demo data
  fastify.get('/api/dump-scanner/demo', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    try {
      if (!simulatorManager) {
        const configStore = (await import('../services/config-store.js')).getConfigStore();
        const config = await configStore.load();
        simulatorManager = new SimulatorFixturesManager(config.simulator.fixturesPath);
        await simulatorManager.initialize();
      }

      const results = await simulatorManager.getDumpScanResults();

      return reply.send({
        success: true,
        data: { results }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Format bytes utility
  fastify.get('/api/dump-scanner/format-bytes', async (
    request: FastifyRequest<{ Querystring: { bytes: string } }>,
    reply: FastifyReply
  ) => {
    const bytes = parseInt(request.query.bytes || '0', 10);
    return reply.send({
      success: true,
      data: { formatted: formatBytes(bytes) }
    });
  });
}