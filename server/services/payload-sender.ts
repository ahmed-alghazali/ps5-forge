/**
 * TCP Payload Sender & Ordered Chain Sequencer
 * Raw TCP injector for PS5 payload delivery (ports 9020/9021)
 */

import { promises as fs } from 'fs';
import * as path from 'path';
import * as net from 'net';
import { ConsoleProfile, PayloadChain, PayloadChainStep, PayloadExecutionLog } from '../../shared/types/index.js';

export interface PayloadSenderOptions {
  host: string;
  port: number;
  timeout?: number;
  dryRun?: boolean;
  mockListener?: MockPS5Listener;
}

export interface MockPS5Listener {
  onPayloadReceived: (payload: Buffer, metadata: { chainId: string; stepId: string }) => void;
  simulateResponse: (success: boolean, delayMs?: number) => Promise<void>;
}

export class PayloadSender {
  private options: PayloadSenderOptions;
  private socket: net.Socket | null = null;
  private connected = false;

  constructor(options: PayloadSenderOptions) {
    this.options = {
      timeout: 10000,
      dryRun: false,
      ...options
    };
  }

  async connect(): Promise<void> {
    if (this.options.dryRun && this.options.mockListener) {
      this.connected = true;
      return;
    }

    return new Promise((resolve, reject) => {
      this.socket = new net.Socket();
      this.socket.setTimeout(this.options.timeout!);

      this.socket.on('connect', () => {
        this.connected = true;
        resolve();
      });

      this.socket.on('timeout', () => {
        this.socket?.destroy();
        reject(new Error(`Connection timeout after ${this.options.timeout}ms`));
      });

      this.socket.on('error', (err) => {
        this.connected = false;
        reject(err);
      });

      this.socket.connect(this.options.port, this.options.host);
    });
  }

  async sendPayload(payload: Buffer, metadata?: { chainId: string; stepId: string }): Promise<{ success: boolean; bytesSent: number; durationMs: number; error?: string }> {
    const startTime = Date.now();

    if (this.options.dryRun && this.options.mockListener) {
      await this.options.mockListener.onPayloadReceived(payload, metadata || { chainId: '', stepId: '' });
      await this.options.mockListener.simulateResponse(true, 100);
      return {
        success: true,
        bytesSent: payload.length,
        durationMs: Date.now() - startTime
      };
    }

    if (!this.connected || !this.socket) {
      await this.connect();
    }

    return new Promise((resolve) => {
      if (!this.socket) {
        resolve({ success: false, bytesSent: 0, durationMs: Date.now() - startTime, error: 'Socket not initialized' });
        return;
      }

      const timeout = setTimeout(() => {
        this.socket?.destroy();
        this.connected = false;
        resolve({ success: false, bytesSent: 0, durationMs: Date.now() - startTime, error: 'Send timeout' });
      }, this.options.timeout);

      this.socket.write(payload, (err) => {
        clearTimeout(timeout);
        if (err) {
          this.connected = false;
          resolve({ success: false, bytesSent: 0, durationMs: Date.now() - startTime, error: err.message });
        } else {
          resolve({ success: true, bytesSent: payload.length, durationMs: Date.now() - startTime });
        }
      });
    });
  }

  async disconnect(): Promise<void> {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }
}

export class PayloadChainExecutor {
  private sender: PayloadSender;
  private logs: PayloadExecutionLog[] = [];
  private onLogCallback?: (log: PayloadExecutionLog) => void;

  constructor(sender: PayloadSender, onLog?: (log: PayloadExecutionLog) => void) {
    this.sender = sender;
    this.onLogCallback = onLog;
  }

  async executeChain(chain: PayloadChain): Promise<PayloadExecutionLog[]> {
    this.logs = [];

    for (const step of chain.steps) {
      if (!step.enabled) {
        const log: PayloadExecutionLog = {
          timestamp: new Date(),
          chainId: chain.id,
          stepId: step.id,
          payloadName: step.name,
          status: 'skipped'
        };
        this.logs.push(log);
        this.onLogCallback?.(log);
        continue;
      }

      // Log pending
      let log: PayloadExecutionLog = {
        timestamp: new Date(),
        chainId: chain.id,
        stepId: step.id,
        payloadName: step.name,
        status: 'pending'
      };
      this.logs.push(log);
      this.onLogCallback?.(log);

      // Load payload
      let payload: Buffer;
      try {
        payload = await fs.readFile(step.payloadPath);
      } catch (error) {
        log = {
          timestamp: new Date(),
          chainId: chain.id,
          stepId: step.id,
          payloadName: step.name,
          status: 'failed',
          error: `Failed to load payload: ${error instanceof Error ? error.message : 'Unknown error'}`
        };
        this.logs[this.logs.length - 1] = log; // Replace pending with failed
        this.onLogCallback?.(log);
        continue;
      }

      // Log running
      log = {
        timestamp: new Date(),
        chainId: chain.id,
        stepId: step.id,
        payloadName: step.name,
        status: 'running'
      };
      this.logs[this.logs.length - 1] = log;
      this.onLogCallback?.(log);

      // Send payload
      const result = await this.sender.sendPayload(payload, { chainId: chain.id, stepId: step.id });

      // Log result
      log = {
        timestamp: new Date(),
        chainId: chain.id,
        stepId: step.id,
        payloadName: step.name,
        status: result.success ? 'success' : 'failed',
        durationMs: result.durationMs,
        bytesSent: result.bytesSent,
        error: result.error
      };
      this.logs[this.logs.length - 1] = log;
      this.onLogCallback?.(log);

      if (!result.success) {
        break; // Stop chain on failure
      }

      // Wait for delay
      if (step.delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, step.delayMs));
      }
    }

    return this.logs;
  }

  getLogs(): PayloadExecutionLog[] {
    return this.logs;
  }
}

export class MockPS5ListenerImpl implements MockPS5Listener {
  private receivedPayloads: { payload: Buffer; metadata: { chainId: string; stepId: string } }[] = [];
  private responseSuccess = true;
  private responseDelay = 100;

  async onPayloadReceived(payload: Buffer, metadata: { chainId: string; stepId: string }): Promise<void> {
    this.receivedPayloads.push({ payload, metadata });
    console.log(`[Mock PS5] Received payload: ${payload.length} bytes for ${metadata.chainId}/${metadata.stepId}`);
  }

  async simulateResponse(success: boolean, delayMs?: number): Promise<void> {
    this.responseSuccess = success;
    if (delayMs) this.responseDelay = delayMs;
    await new Promise(resolve => setTimeout(resolve, this.responseDelay));
  }

  getReceivedPayloads() {
    return this.receivedPayloads;
  }

  clear() {
    this.receivedPayloads = [];
  }
}

export function createSamplePayloads(): { kstuff: Buffer; shadowMountPlus: Buffer; krakenMount: Buffer; frameGen: Buffer; fanControl: Buffer } {
  // Create mock payloads with identifiable patterns
  const createPayload = (name: string, size: number): Buffer => {
    const buffer = Buffer.alloc(size);
    buffer.write(name, 0, 'utf-8');
    // Fill rest with pattern
    for (let i = name.length; i < size; i++) {
      buffer[i] = (i * 7 + 13) % 256;
    }
    return buffer;
  };

  return {
    kstuff: createPayload('KSTUFF_PAYLOAD_v1.0', 64 * 1024), // 64KB
    shadowMountPlus: createPayload('SHADOWMOUNT_PLUS_v2.3', 128 * 1024), // 128KB
    krakenMount: createPayload('KRAKEN_MOUNT_v1.5', 256 * 1024), // 256KB
    frameGen: createPayload('FRAME_GEN_v0.9', 32 * 1024), // 32KB
    fanControl: createPayload('FAN_CONTROL_v1.1', 16 * 1024) // 16KB
  };
}

export function createSampleChains(): PayloadChain[] {
  return [
    {
      id: 'chain-1',
      name: 'Full Jailbreak Chain',
      consoleProfileId: 'default',
      steps: [
        { id: 'step-1', name: 'kstuff', payloadPath: './payloads/kstuff.bin', delayMs: 2500, enabled: true },
        { id: 'step-2', name: 'ShadowMount+', payloadPath: './payloads/shadowmount-plus.bin', delayMs: 1000, enabled: true },
        { id: 'step-3', name: 'Kraken Mount', payloadPath: './payloads/kraken-mount.bin', delayMs: 1500, enabled: true },
        { id: 'step-4', name: 'Frame Gen', payloadPath: './payloads/frame-gen.bin', delayMs: 500, enabled: true },
        { id: 'step-5', name: 'Fan Control', payloadPath: './payloads/fan-control.bin', delayMs: 0, enabled: true }
      ]
    },
    {
      id: 'chain-2',
      name: 'Minimal Mount Chain',
      consoleProfileId: 'default',
      steps: [
        { id: 'step-1', name: 'kstuff', payloadPath: './payloads/kstuff.bin', delayMs: 2500, enabled: true },
        { id: 'step-2', name: 'ShadowMount+', payloadPath: './payloads/shadowmount-plus.bin', delayMs: 1000, enabled: true }
      ]
    },
    {
      id: 'chain-3',
      name: 'Performance Chain',
      consoleProfileId: 'default',
      steps: [
        { id: 'step-1', name: 'kstuff', payloadPath: './payloads/kstuff.bin', delayMs: 2500, enabled: true },
        { id: 'step-2', name: 'Frame Gen', payloadPath: './payloads/frame-gen.bin', delayMs: 500, enabled: true },
        { id: 'step-3', name: 'Fan Control', payloadPath: './payloads/fan-control.bin', delayMs: 0, enabled: true }
      ]
    }
  ];
}