/**
 * ps5-forge Main Server Entry Point
 * Fastify backend with all API routes and static file serving
 */

import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyCors from '@fastify/cors';
import fastifyWebsocket from '@fastify/websocket';
import { promises as fs } from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { paramSFORoutes } from './routes/param-sfo.js';
import { dumpScannerRoutes } from './routes/dump-scanner.js';
import { payloadSenderRoutes } from './routes/payload-sender.js';
import { ftpClientRoutes } from './routes/ftp-client.js';
import { configRoutes } from './routes/config.js';
import { ConfigStore, getConfigStore } from './services/config-store.js';
import { SimulatorFixturesManager } from './services/simulator.js';
import { APIResponse, AppConfig } from '../shared/types/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function buildServer(): Promise<Fastify.FastifyInstance> {
  const fastify = Fastify({
    logger: {
      level: 'info',
      transport: {
        target: 'pino-pretty',
        options: { colorize: true }
      }
    }
  });

  // Register plugins
  await fastify.register(fastifyCors, {
    origin: true,
    credentials: true
  });

  await fastify.register(fastifyWebsocket);

  // Register API routes
  await fastify.register(paramSFORoutes, { prefix: '' });
  await fastify.register(dumpScannerRoutes, { prefix: '' });
  await fastify.register(payloadSenderRoutes, { prefix: '' });
  await fastify.register(ftpClientRoutes, { prefix: '' });
  await fastify.register(configRoutes, { prefix: '' });

  // Serve static files from public directory
  const publicPath = path.join(__dirname, '..', 'public');
  await fastify.register(fastifyStatic, {
    root: publicPath,
    prefix: '/',
    decorateReply: false
  });

  // Health check endpoint
  fastify.get('/health', async () => ({
    success: true,
    data: { status: 'ok', timestamp: new Date().toISOString() }
  }));

  // API info endpoint
  fastify.get('/api', async () => ({
    success: true,
    data: {
      name: 'ps5-forge',
      version: '1.0.0',
      description: 'PS5 Homebrew, Dump & Payload Workstation',
      endpoints: {
        paramSFO: '/api/param-sfo/*',
        dumpScanner: '/api/dump-scanner/*',
        payload: '/api/payload/*',
        ftp: '/api/ftp/*',
        config: '/api/config*'
      }
    }
  }));

  // 404 handler for API routes
  fastify.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({
        success: false,
        error: 'API endpoint not found',
        path: request.url
      });
    }
    // For non-API routes, serve index.html (SPA fallback)
    return reply.sendFile('index.html');
  });

  // Error handler
  fastify.setErrorHandler((error, request, reply) => {
    fastify.log.error(error);
    const statusCode = error.statusCode || 500;
    return reply.code(statusCode).send({
      success: false,
      error: error.message,
      ...(process.env['NODE_ENV'] === 'development' && { stack: error.stack })
    });
  });

  return fastify;
}

async function start(): Promise<void> {
  try {
    // Load configuration
    const configStore = getConfigStore();
    const config = await configStore.load();

    // Initialize simulator if enabled
    if (config.simulator.enabled) {
      const simulatorManager = new SimulatorFixturesManager(config.simulator.fixturesPath);
      await simulatorManager.initialize();
      console.log('[Simulator] Initialized with demo fixtures');
    }

    // Build and start server
    const server = await buildServer();
    const host = config.server.host;
    const port = config.server.port;

    await server.listen({ host, port });

    console.log(`
╔══════════════════════════════════════════════════════════════╗
║  ps5-forge v1.0.0 - PS5 Homebrew, Dump & Payload Workstation ║
╠══════════════════════════════════════════════════════════════╣
║  Server running at http://${host}:${port}                              ║
║  API available at http://${host}:${port}/api                        ║
║  Simulator: ${config.simulator.enabled ? 'ENABLED' : 'DISABLED'}                                         ║
╚══════════════════════════════════════════════════════════════╝
    `);

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      console.log(`\n[Server] Received ${signal}, shutting down gracefully...`);
      await server.close();
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

  } catch (error) {
    console.error('[Server] Failed to start:', error);
    process.exit(1);
  }
}

// Start server if this is the main module
if (import.meta.url === `file://${process.argv[1]}`) {
  start();
}

export { buildServer, start };