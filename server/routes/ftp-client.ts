/**
 * FTP Client API Routes
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { promises as fs } from 'fs';
import * as path from 'path';
import { FTPClient, MockFTPServerImpl, createMockFTPServerWithFixtures } from '../services/ftp-client.js';
import { ConfigStore, getConfigStore } from '../services/config-store.js';
import { APIResponse, FTPFile, FTPTransferResult } from '../../shared/types/index.js';

interface FTPConnectRequest {
  consoleProfileId: string;
  mockMode?: boolean;
}

interface FTPListRequest {
  remotePath?: string;
}

interface FTPTransferRequest {
  localPath: string;
  remotePath: string;
}

interface FTPVerifyRequest {
  remotePath: string;
  expectedSHA256: string;
}

interface FTPMkdirRequest {
  remotePath: string;
}

interface FTPDeleteRequest {
  remotePath: string;
}

const ftpClients = new Map<string, FTPClient>();
const mockServers = new Map<string, MockFTPServerImpl>();

export async function ftpClientRoutes(fastify: FastifyInstance): Promise<void> {
  const configStore = getConfigStore();

  // Connect to FTP
  fastify.post<{ Body: FTPConnectRequest }>('/api/ftp/connect', async (
    request: FastifyRequest<{ Body: FTPConnectRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, mockMode = false } = request.body;

      if (!consoleProfileId) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId is required' });
      }

      const profile = await configStore.getConsoleProfile(consoleProfileId);
      if (!profile) {
        return reply.code(404).send({ success: false, error: 'Console profile not found' });
      }

      // Check if already connected
      if (ftpClients.has(consoleProfileId)) {
        const existing = ftpClients.get(consoleProfileId)!;
        if (existing.isConnected()) {
          return reply.send({ success: true, data: { connected: true }, message: 'Already connected' });
        }
      }

      let mockServer: MockFTPServerImpl | undefined;
      if (mockMode) {
        mockServer = await createMockFTPServerWithFixtures();
        mockServers.set(consoleProfileId, mockServer);
      }

      const client = new FTPClient({
        host: profile.ip,
        port: profile.ftpPort,
        username: profile.username,
        password: profile.password,
        mockServer
      });

      await client.connect();
      ftpClients.set(consoleProfileId, client);

      return reply.send({
        success: true,
        data: { connected: true, mockMode },
        message: 'Connected to FTP server'
      });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Disconnect from FTP
  fastify.post<{ Body: { consoleProfileId: string } }>('/api/ftp/disconnect', async (
    request: FastifyRequest<{ Body: { consoleProfileId: string } }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId } = request.body;
      if (!consoleProfileId) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId is required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (client) {
        await client.disconnect();
        ftpClients.delete(consoleProfileId);
      }

      const mockServer = mockServers.get(consoleProfileId);
      if (mockServer) {
        await mockServer.stop();
        mockServers.delete(consoleProfileId);
      }

      return reply.send({ success: true, data: { connected: false }, message: 'Disconnected from FTP server' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // List directory
  fastify.post<{ Body: FTPListRequest }>('/api/ftp/list', async (
    request: FastifyRequest<{ Body: FTPListRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId } = request.body as { consoleProfileId: string; remotePath?: string };
      const { remotePath = '/' } = request.body as { consoleProfileId: string; remotePath?: string };

      if (!consoleProfileId) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId is required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      const files = await client.listDirectory(remotePath);

      return reply.send({ success: true, data: { files, currentPath: remotePath } });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Upload file
  fastify.post<{ Body: FTPTransferRequest }>('/api/ftp/upload', async (
    request: FastifyRequest<{ Body: FTPTransferRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, localPath, remotePath } = request.body as { consoleProfileId: string; localPath: string; remotePath: string };

      if (!consoleProfileId || !localPath || !remotePath) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId, localPath, and remotePath are required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      const resolvedLocalPath = path.resolve(localPath);
      const stats = await fs.stat(resolvedLocalPath);
      if (!stats.isFile()) {
        return reply.code(400).send({ success: false, error: 'Local path is not a file' });
      }

      const result = await client.uploadFile(resolvedLocalPath, remotePath);

      return reply.send({ success: true, data: { result }, message: result.verified ? 'Upload verified' : 'Upload completed (verification failed)' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Download file
  fastify.post<{ Body: FTPTransferRequest }>('/api/ftp/download', async (
    request: FastifyRequest<{ Body: FTPTransferRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, localPath, remotePath } = request.body as { consoleProfileId: string; localPath: string; remotePath: string };

      if (!consoleProfileId || !localPath || !remotePath) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId, localPath, and remotePath are required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      const resolvedLocalPath = path.resolve(localPath);
      await fs.mkdir(path.dirname(resolvedLocalPath), { recursive: true });

      const result = await client.downloadFile(remotePath, resolvedLocalPath);

      return reply.send({ success: true, data: { result }, message: result.verified ? 'Download verified' : 'Download completed (verification failed)' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Verify file
  fastify.post<{ Body: FTPVerifyRequest }>('/api/ftp/verify', async (
    request: FastifyRequest<{ Body: FTPVerifyRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, remotePath, expectedSHA256 } = request.body as { consoleProfileId: string; remotePath: string; expectedSHA256: string };

      if (!consoleProfileId || !remotePath || !expectedSHA256) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId, remotePath, and expectedSHA256 are required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      const verified = await client.verifyFile(remotePath, expectedSHA256);

      return reply.send({ success: true, data: { verified }, message: verified ? 'File verified' : 'File verification failed' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Create directory
  fastify.post<{ Body: FTPMkdirRequest }>('/api/ftp/mkdir', async (
    request: FastifyRequest<{ Body: FTPMkdirRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, remotePath } = request.body as { consoleProfileId: string; remotePath: string };

      if (!consoleProfileId || !remotePath) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId and remotePath are required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      await client.createDirectory(remotePath);

      return reply.send({ success: true, message: 'Directory created' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Delete file
  fastify.post<{ Body: FTPDeleteRequest }>('/api/ftp/delete', async (
    request: FastifyRequest<{ Body: FTPDeleteRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, remotePath } = request.body as { consoleProfileId: string; remotePath: string };

      if (!consoleProfileId || !remotePath) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId and remotePath are required' });
      }

      const client = ftpClients.get(consoleProfileId);
      if (!client || !client.isConnected()) {
        return reply.code(400).send({ success: false, error: 'Not connected to FTP server' });
      }

      await client.deleteFile(remotePath);

      return reply.send({ success: true, message: 'File deleted' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get connection status
  fastify.get<{ Params: { id: string } }>('/api/ftp/status/:id', async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    const { id } = request.params;
    const client = ftpClients.get(id);
    return reply.send({
      success: true,
      data: { connected: client?.isConnected() || false }
    });
  });
}