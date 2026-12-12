/**
 * PS5 param.sfo Binary Parser & Serializer
 * Supports UTF-8 strings, int32 values, key table + data table alignment
 */

import { ParamSFOData, ParamSFOEntry, HexDiff } from '../../shared/types/index.js';

const MAGIC = 0x4F465350; // 'PSFO' in little-endian
const VERSION = 1.1;
const ALIGNMENT = 4;

export class ParamSFOParser {
  static parse(buffer: Buffer): ParamSFOData {
    if (buffer.length < 20) {
      throw new Error('Buffer too small to be a valid param.sfo');
    }

    // Read header
    const magic = buffer.readUInt32LE(0);
    if (magic !== MAGIC) {
      throw new Error(`Invalid magic number: expected 0x${MAGIC.toString(16)}, got 0x${magic.toString(16)}`);
    }

    const version = buffer.readFloatLE(4);
    const keyTableOffset = buffer.readUInt32LE(8);
    const dataTableOffset = buffer.readUInt32LE(12);
    const entryCount = buffer.readUInt32LE(16);

    if (entryCount === 0 || entryCount > 1000) {
      throw new Error(`Invalid entry count: ${entryCount}`);
    }

    const entries: ParamSFOEntry[] = [];
    const indexTableOffset = 20;

    for (let i = 0; i < entryCount; i++) {
      const entryOffset = indexTableOffset + i * 16;
      if (entryOffset + 16 > buffer.length) {
        throw new Error(`Entry ${i} index table out of bounds`);
      }

      const keyOffset = buffer.readUInt16LE(entryOffset);
      const paramFmt = buffer.readUInt16LE(entryOffset + 2);
      const paramLen = buffer.readUInt32LE(entryOffset + 4);
      const paramMaxLen = buffer.readUInt32LE(entryOffset + 8);
      const dataOffset = buffer.readUInt32LE(entryOffset + 12);

      // Read key from key table
      const keyStart = keyTableOffset + keyOffset;
      let keyEnd = keyStart;
      while (keyEnd < buffer.length && buffer[keyEnd] !== 0) keyEnd++;
      const key = buffer.subarray(keyStart, keyEnd).toString('utf-8');

      // Read value from data table
      const valueStart = dataTableOffset + dataOffset;
      const valueEnd = valueStart + paramLen;
      if (valueEnd > buffer.length) {
        throw new Error(`Value for key '${key}' out of bounds`);
      }

      let value: string | number;
      if (paramFmt === 0x0400) { // UTF-8 string
        value = buffer.subarray(valueStart, valueEnd).toString('utf-8').replace(/\0+$/, '');
      } else if (paramFmt === 0x0200) { // int32
        value = buffer.readInt32LE(valueStart);
      } else {
        // Unknown format, treat as raw bytes
        value = buffer.subarray(valueStart, valueEnd).toString('hex');
      }

      entries.push({ key, type: paramFmt === 0x0400 ? 'string' : 'int32', value });
    }

    return { entries, raw: buffer };
  }

  static serialize(data: ParamSFOData): Buffer {
    const entries = data.entries;
    const entryCount = entries.length;

    // Calculate key table
    const keyTable: Buffer[] = [];
    let keyTableSize = 0;
    const keyOffsets: number[] = [];

    for (const entry of entries) {
      keyOffsets.push(keyTableSize);
      const keyBuffer = Buffer.from(entry.key + '\0', 'utf-8');
      keyTable.push(keyBuffer);
      keyTableSize += keyBuffer.length;
    }

    // Align key table
    const keyTablePadding = (ALIGNMENT - (keyTableSize % ALIGNMENT)) % ALIGNMENT;
    keyTableSize += keyTablePadding;

    // Calculate data table
    const dataTable: Buffer[] = [];
    let dataTableSize = 0;
    const dataOffsets: number[] = [];
    const paramFmts: number[] = [];
    const paramLens: number[] = [];
    const paramMaxLens: number[] = [];

    for (const entry of entries) {
      dataOffsets.push(dataTableSize);
      if (entry.type === 'string') {
        paramFmts.push(0x0400);
        const strBuffer = Buffer.from(entry.value as string, 'utf-8');
        const paddedLen = this.alignUp(strBuffer.length + 1, ALIGNMENT); // +1 for null terminator
        paramLens.push(strBuffer.length);
        paramMaxLens.push(paddedLen);
        dataTable.push(strBuffer);
        // Pad to alignment
        const padding = paddedLen - strBuffer.length;
        if (padding > 0) {
          dataTable.push(Buffer.alloc(padding));
        }
        dataTableSize += paddedLen;
      } else {
        paramFmts.push(0x0200);
        paramLens.push(4);
        paramMaxLens.push(4);
        const intBuffer = Buffer.alloc(4);
        intBuffer.writeInt32LE(entry.value as number, 0);
        dataTable.push(intBuffer);
        dataTableSize += 4;
      }
    }

    // Align data table
    const dataTablePadding = (ALIGNMENT - (dataTableSize % ALIGNMENT)) % ALIGNMENT;
    dataTableSize += dataTablePadding;

    // Build index table
    const indexTableSize = entryCount * 16;
    const headerSize = 20;
    const keyTableOffset = headerSize + indexTableSize;
    const dataTableOffset = keyTableOffset + keyTableSize;

    const totalSize = dataTableOffset + dataTableSize;
    const result = Buffer.alloc(totalSize);

    // Write header
    result.writeUInt32LE(MAGIC, 0);
    result.writeFloatLE(VERSION, 4);
    result.writeUInt32LE(keyTableOffset, 8);
    result.writeUInt32LE(dataTableOffset, 12);
    result.writeUInt32LE(entryCount, 16);

    // Write index table
    for (let i = 0; i < entryCount; i++) {
      const offset = headerSize + i * 16;
      result.writeUInt16LE(keyOffsets[i]!, offset);
      result.writeUInt16LE(paramFmts[i]!, offset + 2);
      result.writeUInt32LE(paramLens[i]!, offset + 4);
      result.writeUInt32LE(paramMaxLens[i]!, offset + 8);
      result.writeUInt32LE(dataOffsets[i]!, offset + 12);
    }

    // Write key table
    let keyPos = keyTableOffset;
    for (const keyBuf of keyTable) {
      keyBuf.copy(result, keyPos);
      keyPos += keyBuf.length;
    }
    // Padding
    keyPos += keyTablePadding;

    // Write data table
    let dataPos = dataTableOffset;
    for (const dataBuf of dataTable) {
      dataBuf.copy(result, dataPos);
      dataPos += dataBuf.length;
    }
    // Padding
    dataPos += dataTablePadding;

    return result;
  }

  static toJSON(data: ParamSFOData): Record<string, string | number> {
    const obj: Record<string, string | number> = {};
    for (const entry of data.entries) {
      obj[entry.key] = entry.value;
    }
    return obj;
  }

  static fromJSON(obj: Record<string, string | number>): ParamSFOData {
    const entries: ParamSFOEntry[] = [];
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'number' && Number.isInteger(value)) {
        entries.push({ key, type: 'int32', value });
      } else {
        entries.push({ key, type: 'string', value: String(value) });
      }
    }
    return { entries };
  }

  static generateHexDiff(oldBuffer: Buffer, newBuffer: Buffer): HexDiff[] {
    const diffs: HexDiff[] = [];
    const maxLen = Math.max(oldBuffer.length, newBuffer.length);

    for (let i = 0; i < maxLen; i++) {
      const oldByte = i < oldBuffer.length ? oldBuffer[i] : null;
      const newByte = i < newBuffer.length ? newBuffer[i] : null;

      if (oldByte !== newByte) {
        // Group consecutive differences
        let j = i + 1;
        const oldBytes: number[] = [oldByte ?? 0];
        const newBytes: number[] = [newByte ?? 0];

        while (j < maxLen) {
          const ob = j < oldBuffer.length ? oldBuffer[j] : null;
          const nb = j < newBuffer.length ? newBuffer[j] : null;
          if (ob !== nb) {
            oldBytes.push(ob ?? 0);
            newBytes.push(nb ?? 0);
            j++;
          } else {
            break;
          }
        }

        diffs.push({
          offset: i,
          oldBytes,
          newBytes,
          description: `Changed ${oldBytes.length} byte(s) at offset 0x${i.toString(16).toUpperCase().padStart(8, '0')}`
        });

        i = j - 1;
      }
    }

    return diffs;
  }

  static getKnownKeys(): string[] {
    return [
      'TITLE',
      'TITLE_ID',
      'APP_VER',
      'SYSTEM_VER',
      'CATEGORY',
      'PARENTAL_LEVEL',
      'REGION_DENY',
      'VERSION',
      'CATEGORY_2',
      'ATTRIBUTE',
      'CONTENT_ID',
      'PRODUCT_CODE',
      'MASTER_DISC',
      'PARENTAL_LEVEL_2',
      'TITLE_00',
      'TITLE_01',
      'TITLE_02',
      'TITLE_03',
      'TITLE_04',
      'TITLE_05',
      'TITLE_06',
      'TITLE_07',
      'TITLE_08',
      'TITLE_09',
      'TITLE_10',
      'TITLE_11',
      'TITLE_12',
      'TITLE_13',
      'TITLE_14',
      'TITLE_15'
    ];
  }

  static validateEntry(key: string, value: string | number): { valid: boolean; error?: string } {
    const knownKeys = this.getKnownKeys();
    if (!knownKeys.includes(key)) {
      return { valid: false, error: `Unknown key: ${key}` };
    }

    switch (key) {
      case 'TITLE_ID':
        if (typeof value !== 'string' || !/^[A-Z0-9]{4}[0-9]{5}$/.test(value)) {
          return { valid: false, error: 'TITLE_ID must be format XXXX12345' };
        }
        break;
      case 'APP_VER':
        if (typeof value !== 'string' || !/^\d+\.\d+$/.test(value)) {
          return { valid: false, error: 'APP_VER must be format X.Y' };
        }
        break;
      case 'SYSTEM_VER':
        if (typeof value !== 'string' || !/^\d+\.\d+$/.test(value)) {
          return { valid: false, error: 'SYSTEM_VER must be format X.YZ' };
        }
        break;
      case 'CATEGORY':
        if (typeof value !== 'string' || !/^(gd|gd2|ac|av|ms)$/.test(value)) {
          return { valid: false, error: 'CATEGORY must be gd, gd2, ac, av, or ms' };
        }
        break;
      case 'PARENTAL_LEVEL':
        if (typeof value !== 'number' || value < 1 || value > 11) {
          return { valid: false, error: 'PARENTAL_LEVEL must be 1-11' };
        }
        break;
    }

    return { valid: true };
  }

  private static alignUp(value: number, alignment: number): number {
    return Math.ceil(value / alignment) * alignment;
  }
}

export function createSampleParamSFO(): Buffer {
  const data = ParamSFOParser.fromJSON({
    TITLE: 'Sample PS5 Game',
    TITLE_ID: 'CUSA12345',
    APP_VER: '1.00',
    SYSTEM_VER: '5.00',
    CATEGORY: 'gd',
    PARENTAL_LEVEL: 3,
    REGION_DENY: 0,
    VERSION: '01.00',
    ATTRIBUTE: 0,
    CONTENT_ID: 'UP0000-CUSA12345_00-GAME000000000000',
    PRODUCT_CODE: 'CUSA12345',
    MASTER_DISC: '0',
    PARENTAL_LEVEL_2: 3
  });
  return ParamSFOParser.serialize(data);
}