/**
 * Payload Sender & Chain Sequencer API Routes
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PayloadSender, PayloadChainExecutor, MockPS5ListenerImpl, createSamplePayloads, createSampleChains } from '../services/payload-sender.js';
import { ConfigStore, getConfigStore } from '../services/config-store.js';
import { SimulatorFixturesManager } from '../services/simulator.js';
import { APIResponse, ConsoleProfile, PayloadChain, PayloadChainStep, PayloadExecutionLog } from '../../shared/types/index.js';

interface SendPayloadRequest {
  consoleProfileId: string;
  payloadPath: string;
  dryRun?: boolean;
}

interface ExecuteChainRequest {
  chainId: string;
  dryRun?: boolean;
}

interface CreateChainRequest {
  name: string;
  consoleProfileId: string;
  steps: Omit<PayloadChainStep, 'id'>[];
}

interface UpdateChainRequest {
  chainId: string;
  name?: string;
  steps?: PayloadChainStep[];
}

interface CreateProfileRequest {
  name: string;
  ip: string;
  payloadPort: number;
  ftpPort: number;
  payloadDirectory: string;
  username?: string;
  password?: string;
}

let simulatorManager: SimulatorFixturesManager | null = null;
let mockListener: MockPS5ListenerImpl | null = null;
const activeExecutors = new Map<string, PayloadChainExecutor>();

export async function payloadSenderRoutes(fastify: FastifyInstance): Promise<void> {
  const configStore = getConfigStore();

  // Initialize mock listener for dry-run mode
  if (!mockListener) {
    mockListener = new MockPS5ListenerImpl();
  }

  // Console Profiles
  fastify.get('/api/payload/profiles', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const profiles = await configStore.getConsoleProfiles();
    return reply.send({ success: true, data: { profiles } });
  });

  fastify.post<{ Body: CreateProfileRequest }>('/api/payload/profiles', async (
    request: FastifyRequest<{ Body: CreateProfileRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { name, ip, payloadPort, ftpPort, payloadDirectory, username, password } = request.body;

      if (!name || !ip || !payloadPort || !ftpPort || !payloadDirectory) {
        return reply.code(400).send({ success: false, error: 'Missing required fields' });
      }

      const profile: ConsoleProfile = {
        id: `profile-${Date.now()}`,
        name,
        ip,
        payloadPort,
        ftpPort,
        payloadDirectory,
        username,
        password
      };

      const profiles = await configStore.addConsoleProfile(profile);
      return reply.send({ success: true, data: { profiles }, message: 'Profile created' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  fastify.delete<{ Params: { id: string } }>('/api/payload/profiles/:id', async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    const { id } = request.params;
    const deleted = await configStore.deleteConsoleProfile(id);
    return reply.send({ success: true, data: { deleted }, message: deleted ? 'Profile deleted' : 'Profile not found' });
  });

  // Payload Chains
  fastify.get('/api/payload/chains', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const chains = await configStore.getPayloadChains();
    return reply.send({ success: true, data: { chains } });
  });

  fastify.post<{ Body: CreateChainRequest }>('/api/payload/chains', async (
    request: FastifyRequest<{ Body: CreateChainRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { name, consoleProfileId, steps } = request.body;

      if (!name || !consoleProfileId || !steps || !Array.isArray(steps)) {
        return reply.code(400).send({ success: false, error: 'Missing required fields' });
      }

      const chain: PayloadChain = {
        id: `chain-${Date.now()}`,
        name,
        consoleProfileId,
        steps: steps.map((step, index) => ({
          ...step,
          id: `step-${Date.now()}-${index}`,
          enabled: step.enabled ?? true
        }))
      };

      const chains = await configStore.addPayloadChain(chain);
      return reply.send({ success: true, data: { chains }, message: 'Chain created' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  fastify.put<{ Body: UpdateChainRequest }>('/api/payload/chains', async (
    request: FastifyRequest<{ Body: UpdateChainRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { chainId, name, steps } = request.body;
      if (!chainId) {
        return reply.code(400).send({ success: false, error: 'chainId is required' });
      }

      const chain = await configStore.updatePayloadChain(chainId, { name, steps });
      if (!chain) {
        return reply.code(404).send({ success: false, error: 'Chain not found' });
      }

      return reply.send({ success: true, data: { chain }, message: 'Chain updated' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  fastify.delete<{ Params: { id: string } }>('/api/payload/chains/:id', async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    const { id } = request.params;
    const deleted = await configStore.deletePayloadChain(id);
    return reply.send({ success: true, data: { deleted }, message: deleted ? 'Chain deleted' : 'Chain not found' });
  });

  // Send single payload
  fastify.post<{ Body: SendPayloadRequest }>('/api/payload/send', async (
    request: FastifyRequest<{ Body: SendPayloadRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { consoleProfileId, payloadPath, dryRun = false } = request.body;

      if (!consoleProfileId || !payloadPath) {
        return reply.code(400).send({ success: false, error: 'consoleProfileId and payloadPath are required' });
      }

      const profile = await configStore.getConsoleProfile(consoleProfileId);
      if (!profile) {
        return reply.code(404).send({ success: false, error: 'Console profile not found' });
      }

      const resolvedPayloadPath = path.resolve(payloadPath);
      const payloadBuffer = await fs.readFile(resolvedPayloadPath);

      const sender = new PayloadSender({
        host: profile.ip,
        port: profile.payloadPort,
        dryRun,
        mockListener: dryRun ? mockListener! : undefined
      });

      await sender.connect();
      const result = await sender.sendPayload(payloadBuffer);
      await sender.disconnect();

      return reply.send({
        success: true,
        data: { result },
        message: result.success ? 'Payload sent successfully' : 'Payload send failed'
      });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Execute chain
  fastify.post<{ Body: ExecuteChainRequest }>('/api/payload/execute-chain', async (
    request: FastifyRequest<{ Body: ExecuteChainRequest }>,
    reply: FastifyReply
  ) => {
    try {
      const { chainId, dryRun = false } = request.body;

      if (!chainId) {
        return reply.code(400).send({ success: false, error: 'chainId is required' });
      }

      const chain = await configStore.getPayloadChain(chainId);
      if (!chain) {
        return reply.code(404).send({ success: false, error: 'Chain not found' });
      }

      const profile = await configStore.getConsoleProfile(chain.consoleProfileId);
      if (!profile) {
        return reply.code(404).send({ success: false, error: 'Console profile not found' });
      }

      const sender = new PayloadSender({
        host: profile.ip,
        port: profile.payloadPort,
        dryRun,
        mockListener: dryRun ? mockListener! : undefined
      });

      const executor = new PayloadChainExecutor(sender, (log) => {
        // Broadcast log via WebSocket (would be implemented with @fastify/websocket)
        fastify.log.info(`Chain ${chainId} step ${log.stepId}: ${log.status}`);
      });

      activeExecutors.set(chainId, executor);

      try {
        await sender.connect();
        const logs = await executor.executeChain(chain);
        await sender.disconnect();

        activeExecutors.delete(chainId);

        return reply.send({
          success: true,
          data: { logs },
          message: 'Chain execution completed'
        });
      } catch (error) {
        activeExecutors.delete(chainId);
        throw error;
      }
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get chain execution logs
  fastify.get<{ Params: { id: string } }>('/api/payload/chains/:id/logs', async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply
  ) => {
    const { id } = request.params;
    const executor = activeExecutors.get(id);
    if (executor) {
      return reply.send({ success: true, data: { logs: executor.getLogs() } });
    }
    return reply.code(404).send({ success: false, error: 'No active execution for this chain' });
  });

  // Demo/sample data
  fastify.get('/api/payload/demo', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    try {
      if (!simulatorManager) {
        const config = await configStore.load();
        simulatorManager = new SimulatorFixturesManager(config.simulator.fixturesPath);
        await simulatorManager.initialize();
      }

      const chains = createSampleChains();
      const logs = await simulatorManager.getSamplePayloadExecutionLogs();

      return reply.send({
        success: true,
        data: { chains, logs }
      });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Sample payloads info
  fastify.get('/api/payload/sample-payloads', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const payloads = createSamplePayloads();
    const info = Object.entries(payloads).map(([name, buffer]) => ({
      name,
      size: buffer.length,
      sizeFormatted: formatBytes(buffer.length)
    }));

    return reply.send({ success: true, data: { payloads: info } });
  });

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}