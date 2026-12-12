/**
 * Param SFO API Routes
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { promises as fs } from 'fs';
import * as path from 'path';
import { ParamSFOParser } from '../services/param-sfo.js';
import { ConfigStore, getConfigStore } from '../services/config-store.js';
import { APIResponse, ParamSFOData, HexDiff } from '../../shared/types/index.js';

interface ParamSFOInspectRequest {
  filePath: string;
}

interface ParamSFOEditRequest {
  filePath: string;
  entries: { key: string; value: string | number }[];
  createBackup?: boolean;
}

interface ParamSFOHexDiffRequest {
  filePath: string;
  newEntries: { key: string; value: string | number }[];
}

export async function paramSFORoutes(fastify: FastifyInstance): Promise<void> {
  const configStore = getConfigStore();

  // Inspect param.sfo or param.json
  fastify.post<{ Body: ParamSFOInspectRequest }>('/api/param-sfo/inspect', async (
    request: FastifyRequest<{ Body: ParamSFOInspectRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { filePath } = request.body;
      if (!filePath) {
        return reply.code(400).send({ success: false, error: 'filePath is required' });
      }

      const resolvedPath = path.resolve(filePath);
      const stats = await fs.stat(resolvedPath);
      if (!stats.isFile()) {
        return reply.code(400).send({ success: false, error: 'Path is not a file' });
      }

      const ext = path.extname(resolvedPath).toLowerCase();
      let data: ParamSFOData;

      if (ext === '.json') {
        const content = await fs.readFile(resolvedPath, 'utf-8');
        const json = JSON.parse(content);
        data = ParamSFOParser.fromJSON(json);
      } else {
        const buffer = await fs.readFile(resolvedPath);
        data = ParamSFOParser.parse(buffer);
      }

      const response: APIResponse<ParamSFOData & { json: Record<string, string | number> }> = {
        success: true,
        data: {
          ...data,
          json: ParamSFOParser.toJSON(data)
        }
      };

      return reply.send(response);
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Edit param.sfo / param.json
  fastify.post<{ Body: ParamSFOEditRequest }>('/api/param-sfo/edit', async (
    request: FastifyRequest<{ Body: ParamSFOEditRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { filePath, entries, createBackup = true } = request.body;
      if (!filePath) {
        return reply.code(400).send({ success: false, error: 'filePath is required' });
      }
      if (!entries || entries.length === 0) {
        return reply.code(400).send({ success: false, error: 'entries array is required' });
      }

      const resolvedPath = path.resolve(filePath);
      const stats = await fs.stat(resolvedPath);
      if (!stats.isFile()) {
        return reply.code(400).send({ success: false, error: 'Path is not a file' });
      }

      // Validate entries
      const validationErrors: string[] = [];
      for (const entry of entries) {
        const validation = ParamSFOParser.validateEntry(entry.key, entry.value);
        if (!validation.valid) {
          validationErrors.push(`${entry.key}: ${validation.error}`);
        }
      }

      if (validationErrors.length > 0) {
        return reply.code(400).send({
          success: false,
          error: 'Validation failed',
          message: validationErrors.join('; ')
        });
      }

      // Read original
      const originalBuffer = await fs.readFile(resolvedPath);
      const ext = path.extname(resolvedPath).toLowerCase();
      let originalData: ParamSFOData;

      if (ext === '.json') {
        const content = await fs.readFile(resolvedPath, 'utf-8');
        const json = JSON.parse(content);
        originalData = ParamSFOParser.fromJSON(json);
      } else {
        originalData = ParamSFOParser.parse(originalBuffer);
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

      const newData: ParamSFOData = { entries: mergedEntries };

      // Generate new buffer
      let newBuffer: Buffer;
      if (ext === '.json') {
        newBuffer = Buffer.from(JSON.stringify(ParamSFOParser.toJSON(newData), null, 2), 'utf-8');
      } else {
        newBuffer = ParamSFOParser.serialize(newData);
      }

      // Create backup if requested
      let backupPath: string | undefined;
      if (createBackup) {
        backupPath = await configStore.createBackup(resolvedPath, originalBuffer);
      }

      // Write new file
      await fs.writeFile(resolvedPath, newBuffer);

      // Generate hex diff
      const hexDiffs = ParamSFOParser.generateHexDiff(originalBuffer, newBuffer);

      const response: APIResponse<{ backupPath?: string; hexDiffs: HexDiff[] }> = {
        success: true,
        data: { backupPath, hexDiffs },
        message: 'File updated successfully'
      };

      return reply.send(response);
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Generate hex diff preview
  fastify.post<{ Body: ParamSFOHexDiffRequest }>('/api/param-sfo/hex-diff', async (
    request: FastifyRequest<{ Body: ParamSFOHexDiffRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { filePath, newEntries } = request.body;
      if (!filePath || !newEntries) {
        return reply.code(400).send({ success: false, error: 'filePath and newEntries are required' });
      }

      const resolvedPath = path.resolve(filePath);
      const originalBuffer = await fs.readFile(resolvedPath);
      const ext = path.extname(resolvedPath).toLowerCase();
      let originalData: ParamSFOData;

      if (ext === '.json') {
        const content = await fs.readFile(resolvedPath, 'utf-8');
        const json = JSON.parse(content);
        originalData = ParamSFOParser.fromJSON(json);
      } else {
        originalData = ParamSFOParser.parse(originalBuffer);
      }

      // Merge entries
      const mergedEntries = [...originalData.entries];
      for (const newEntry of newEntries) {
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

      const newData: ParamSFOData = { entries: mergedEntries };
      let newBuffer: Buffer;
      if (ext === '.json') {
        newBuffer = Buffer.from(JSON.stringify(ParamSFOParser.toJSON(newData), null, 2), 'utf-8');
      } else {
        newBuffer = ParamSFOParser.serialize(newData);
      }

      const hexDiffs = ParamSFOParser.generateHexDiff(originalBuffer, newBuffer);

      return reply.send({
        success: true,
        data: { hexDiffs }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Restore backup
  fastify.post<{ Body: { backupPath: string; targetPath: string } }>('/api/param-sfo/restore-backup', async (
    request: FastifyRequest<{ Body: { backupPath: string; targetPath: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { backupPath, targetPath } = request.body;
      if (!backupPath || !targetPath) {
        return reply.code(400).send({ success: false, error: 'backupPath and targetPath are required' });
      }

      await configStore.restoreBackup(backupPath, targetPath);

      return reply.send({
        success: true,
        message: 'Backup restored successfully'
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // List backups
  fastify.get('/api/param-sfo/backups', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    try {
      const backups = await configStore.listBackups();
      return reply.send({
        success: true,
        data: { backups }
      });
    } catch (error) {
      return reply.code(500).send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get known keys for validation
  fastify.get('/api/param-sfo/known-keys', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    return reply.send({
      success: true,
      data: { keys: ParamSFOParser.getKnownKeys() }
    });
  });
}