import { describe, it, expect } from 'vitest';
import {
  uint8ArrayToHex,
  hexToUint8Array,
  isValidClientKeyHex,
} from './client-key.js';

describe('uint8ArrayToHex', () => {
  it('converts bytes to hex string correctly', () => {
    const bytes = new Uint8Array([0xff, 0x00, 0x1a, 0xab]);
    expect(uint8ArrayToHex(bytes)).toBe('ff001aab');
  });

  it('handles single byte', () => {
    const bytes = new Uint8Array([0xff]);
    expect(uint8ArrayToHex(bytes)).toBe('ff');
  });

  it('handles empty array', () => {
    const bytes = new Uint8Array([]);
    expect(uint8ArrayToHex(bytes)).toBe('');
  });

  it('pads single-digit hex values with leading zero', () => {
    const bytes = new Uint8Array([0x00, 0x01, 0x02, 0x0f]);
    expect(uint8ArrayToHex(bytes)).toBe('0001020f');
  });
});

describe('hexToUint8Array', () => {
  it('converts hex string to bytes correctly', () => {
    const hex = 'ff001aab';
    const result = hexToUint8Array(hex);
    expect(result).toEqual(new Uint8Array([0xff, 0x00, 0x1a, 0xab]));
  });

  it('handles empty string', () => {
    const result = hexToUint8Array('');
    expect(result).toEqual(new Uint8Array([]));
  });

  it('handles single byte hex', () => {
    const result = hexToUint8Array('ff');
    expect(result).toEqual(new Uint8Array([0xff]));
  });

  it('roundtrips with uint8ArrayToHex', () => {
    const original = new Uint8Array([0xff, 0x00, 0x1a, 0xab, 0x12, 0x34]);
    const hex = uint8ArrayToHex(original);
    const restored = hexToUint8Array(hex);
    expect(restored).toEqual(original);
  });

  it('handles leading zeros correctly', () => {
    const hex = '0001020f';
    const result = hexToUint8Array(hex);
    expect(result).toEqual(new Uint8Array([0x00, 0x01, 0x02, 0x0f]));
  });
});

describe('isValidClientKeyHex', () => {
  it('accepts valid 64-character hex string', () => {
    const validKey = 'a'.repeat(64);
    expect(isValidClientKeyHex(validKey)).toBe(true);
  });

  it('accepts mixed case hex', () => {
    const validKey = 'AbCdEf1234567890'.repeat(4);
    expect(isValidClientKeyHex(validKey)).toBe(true);
  });

  it('rejects string shorter than 64 characters', () => {
    const shortKey = 'a'.repeat(63);
    expect(isValidClientKeyHex(shortKey)).toBe(false);
  });

  it('rejects string longer than 64 characters', () => {
    const longKey = 'a'.repeat(65);
    expect(isValidClientKeyHex(longKey)).toBe(false);
  });

  it('rejects non-hex characters', () => {
    const invalidKey = 'g'.repeat(64);
    expect(isValidClientKeyHex(invalidKey)).toBe(false);
  });

  it('rejects string with spaces', () => {
    const invalidKey = 'a'.repeat(32) + ' ' + 'a'.repeat(31);
    expect(isValidClientKeyHex(invalidKey)).toBe(false);
  });

  it('rejects all-zeros string', () => {
    const allZeros = '0'.repeat(64);
    expect(isValidClientKeyHex(allZeros)).toBe(false);
  });

  it('accepts a mixed hex key', () => {
    const key = 'a1b2c3d4'.repeat(8);
    expect(isValidClientKeyHex(key)).toBe(true);
  });
});
