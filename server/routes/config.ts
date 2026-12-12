/**
 * Configuration API Routes
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ConfigStore, getConfigStore } from '../services/config-store.js';
import { APIResponse, AppConfig, ConsoleProfile, PayloadChain } from '../../shared/types/index.js';

export async function configRoutes(fastify: FastifyInstance): Promise<void> {
  const configStore = getConfigStore();

  // Get full config
  fastify.get('/api/config', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const config = await configStore.load();
    return reply.send({ success: true, data: { config } });
  });

  // Update config
  fastify.put<{ Body: Partial<AppConfig> }>('/api/config', async (
    request: FastifyRequest<{ Body: Partial<AppConfig> }>,
    reply: FastifyReply
  ) => {
    try {
      const updates = request.body;
      const config = await configStore.updateConfig(updates);
      return reply.send({ success: true, data: { config }, message: 'Config updated' });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Simulator toggle
  fastify.post<{ Body: { enabled: boolean } }>('/api/config/simulator', async (
    request: FastifyRequest<{ Body: { enabled: boolean } }>,
    reply: FastifyReply
  ) => {
    try {
      const { enabled } = request.body;
      const config = await configStore.updateConfig({
        simulator: { ...(await configStore.getConfig()).simulator, enabled }
      });
      return reply.send({ success: true, data: { config }, message: `Simulator ${enabled ? 'enabled' : 'disabled'}` });
    } catch (error) {
      return reply.code(500).send({ success: false, error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get simulator status
  fastify.get('/api/config/simulator', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    const config = await configStore.load();
    return reply.send({ success: true, data: { simulator: config.simulator } });
  });

  // Health check
  fastify.get('/api/health', async (
    request: FastifyRequest,
    reply: FastifyReply
  ) => {
    return reply.send({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        version: '1.0.0'
      }
    });
  });
}