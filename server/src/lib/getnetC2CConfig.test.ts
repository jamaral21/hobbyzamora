import { describe, expect, it } from 'vitest';
import { isGetnetC2CConfigured, type GetnetC2CConfig } from './getnetC2CConfig.js';

const configured: GetnetC2CConfig = {
  clientId: 'client-id',
  clientSecret: 'client-secret',
  terminalId: 'terminal-id',
  branchId: 123,
  serialNumber: 'serial-number',
};

describe('Getnet C2C configuration', () => {
  it('requires every credential and terminal setting', () => {
    expect(isGetnetC2CConfigured(configured)).toBe(true);
    expect(isGetnetC2CConfigured({ ...configured, clientId: '' })).toBe(false);
    expect(isGetnetC2CConfigured({ ...configured, clientSecret: '' })).toBe(false);
    expect(isGetnetC2CConfigured({ ...configured, terminalId: '' })).toBe(false);
    expect(isGetnetC2CConfigured({ ...configured, branchId: 0 })).toBe(false);
    expect(isGetnetC2CConfigured({ ...configured, serialNumber: '' })).toBe(false);
  });

  it('treats whitespace-only credentials as missing', () => {
    expect(isGetnetC2CConfigured({ ...configured, clientSecret: '   ' })).toBe(false);
  });
});