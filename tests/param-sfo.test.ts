/**
 * Param SFO Parser Tests
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert';
import { ParamSFOParser, createSampleParamSFO } from '../server/services/param-sfo.js';
import { promises as fs } from 'fs';
import * as path from 'path';

describe('ParamSFOParser', () => {
  let sampleBuffer: Buffer;
  let tempDir: string;

  before(async () => {
    sampleBuffer = createSampleParamSFO();
    tempDir = await fs.mkdtemp(path.join(process.cwd(), 'test-'));
  });

  after(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test('should parse valid param.sfo buffer', () => {
    const data = ParamSFOParser.parse(sampleBuffer);

    assert.ok(data.entries.length > 0);
    assert.ok(data.raw);
    assert.strictEqual(data.raw.length, sampleBuffer.length);
  });

  test('should extract known keys correctly', () => {
    const data = ParamSFOParser.parse(sampleBuffer);
    const json = ParamSFOParser.toJSON(data);

    assert.strictEqual(json.TITLE, 'Sample PS5 Game');
    assert.strictEqual(json.TITLE_ID, 'CUSA12345');
    assert.strictEqual(json.APP_VER, '1.00');
    assert.strictEqual(json.SYSTEM_VER, '5.00');
    assert.strictEqual(json.CATEGORY, 'gd');
    assert.strictEqual(json.PARENTAL_LEVEL, 3);
  });

  test('should serialize back to valid buffer', () => {
    const data = ParamSFOParser.parse(sampleBuffer);
    const serialized = ParamSFOParser.serialize(data);

    // Re-parse to verify
    const reparsed = ParamSFOParser.parse(serialized);
    const originalJson = ParamSFOParser.toJSON(data);
    const reparsedJson = ParamSFOParser.toJSON(reparsed);

    assert.deepStrictEqual(reparsedJson, originalJson);
  });

  test('should round-trip through JSON', () => {
    const data = ParamSFOParser.parse(sampleBuffer);
    const json = ParamSFOParser.toJSON(data);
    const fromJson = ParamSFOParser.fromJSON(json);
    const serialized = ParamSFOParser.serialize(fromJson);
    const reparsed = ParamSFOParser.parse(serialized);
    const finalJson = ParamSFOParser.toJSON(reparsed);

    assert.deepStrictEqual(finalJson, json);
  });

  test('should generate hex diff for changes', () => {
    const data = ParamSFOParser.parse(sampleBuffer);
    const originalBuffer = Buffer.from(sampleBuffer);

    // Modify an entry
    const modifiedEntries = [...data.entries];
    const titleIndex = modifiedEntries.findIndex(e => e.key === 'TITLE');
    modifiedEntries[titleIndex] = { ...modifiedEntries[titleIndex], value: 'Modified Title' };

    const modifiedData = { entries: modifiedEntries };
    const modifiedBuffer = ParamSFOParser.serialize(modifiedData);

    const diffs = ParamSFOParser.generateHexDiff(originalBuffer, modifiedBuffer);
    assert.ok(diffs.length > 0);

    // Verify diff contains the change
    const titleDiff = diffs.find(d => d.description.includes('TITLE') || d.oldBytes.length > 0);
    assert.ok(titleDiff);
  });

  test('should validate TITLE_ID format', () => {
    const valid = ParamSFOParser.validateEntry('TITLE_ID', 'CUSA12345');
    assert.strictEqual(valid.valid, true);

    const invalid1 = ParamSFOParser.validateEntry('TITLE_ID', 'INVALID');
    assert.strictEqual(invalid1.valid, false);

    const invalid2 = ParamSFOParser.validateEntry('TITLE_ID', 'cusa12345');
    assert.strictEqual(invalid2.valid, false);
  });

  test('should validate APP_VER format', () => {
    const valid = ParamSFOParser.validateEntry('APP_VER', '1.00');
    assert.strictEqual(valid.valid, true);

    const invalid = ParamSFOParser.validateEntry('APP_VER', '1.0.0');
    assert.strictEqual(invalid.valid, false);
  });

  test('should validate SYSTEM_VER format', () => {
    const valid = ParamSFOParser.validateEntry('SYSTEM_VER', '5.00');
    assert.strictEqual(valid.valid, true);

    const invalid = ParamSFOParser.validateEntry('SYSTEM_VER', '5');
    assert.strictEqual(invalid.valid, false);
  });

  test('should validate CATEGORY values', () => {
    const validGd = ParamSFOParser.validateEntry('CATEGORY', 'gd');
    assert.strictEqual(validGd.valid, true);

    const validAc = ParamSFOParser.validateEntry('CATEGORY', 'ac');
    assert.strictEqual(validAc.valid, true);

    const invalid = ParamSFOParser.validateEntry('CATEGORY', 'invalid');
    assert.strictEqual(invalid.valid, false);
  });

  test('should validate PARENTAL_LEVEL range', () => {
    const valid = ParamSFOParser.validateEntry('PARENTAL_LEVEL', 5);
    assert.strictEqual(valid.valid, true);

    const tooLow = ParamSFOParser.validateEntry('PARENTAL_LEVEL', 0);
    assert.strictEqual(tooLow.valid, false);

    const tooHigh = ParamSFOParser.validateEntry('PARENTAL_LEVEL', 12);
    assert.strictEqual(tooHigh.valid, false);
  });

  test('should reject unknown keys', () => {
    const invalid = ParamSFOParser.validateEntry('UNKNOWN_KEY', 'value');
    assert.strictEqual(invalid.valid, false);
  });

  test('should handle empty buffer error', () => {
    assert.throws(() => {
      ParamSFOParser.parse(Buffer.alloc(10));
    }, /Buffer too small/);
  });

  test('should handle invalid magic number', () => {
    const invalidBuffer = Buffer.from(sampleBuffer);
    invalidBuffer.writeUInt32LE(0xDEADBEEF, 0);

    assert.throws(() => {
      ParamSFOParser.parse(invalidBuffer);
    }, /Invalid magic number/);
  });

  test('should get known keys list', () => {
    const keys = ParamSFOParser.getKnownKeys();
    assert.ok(keys.includes('TITLE'));
    assert.ok(keys.includes('TITLE_ID'));
    assert.ok(keys.includes('APP_VER'));
    assert.ok(keys.length > 10);
  });

  test('should create sample param.sfo', () => {
    const buffer = createSampleParamSFO();
    assert.ok(buffer.length > 100);

    const data = ParamSFOParser.parse(buffer);
    assert.strictEqual(data.entries.length, 13);
  });
});