import { describe, expect, it } from 'vitest';
import { buildGetnetC2CPayload, sanitizeGetnetC2CValue } from './getnetC2CPayload.js';

const base = {
  idTerminal: '800005000',
  idSucursal: 12983,
  serialNumber: 'SNPRUEBA1234',
  printOnPos: false,
  customId: 'order-123',
  softwareName: 'HobbyZamora POS' as const,
  softwareVersion: '1.0.0' as const,
};

describe('Getnet C2C payload building', () => {
  it('maps every supported certification command to the manual command number', () => {
    expect(buildGetnetC2CPayload('POLL', base).command).toBe(106);
    expect(buildGetnetC2CPayload('REFUND', base, { operationId: 123 }).command).toBe(102);
    expect(buildGetnetC2CPayload('CLOSE', base).command).toBe(103);
    expect(buildGetnetC2CPayload('DETAILS', base).command).toBe(105);
    expect(buildGetnetC2CPayload('RETURN', base, { authorizationCode: 'XZ123456', amount: 1500 }).command).toBe(108);
    expect(buildGetnetC2CPayload('DUPLICATE', base, { operationId: 123 }).command).toBe(109);
    expect(buildGetnetC2CPayload('GET_TRANSACTION', base, { idPosTxs: '9957' }).command).toBe(99);
    expect(buildGetnetC2CPayload('C2C_MODE', base, { c2cMode: false }).command).toBe(129);
  });

  it('includes required refund, return, duplicate and transaction fields', () => {
    expect(buildGetnetC2CPayload('REFUND', base, { operationId: 123 })).toMatchObject({
      command: 102,
      operationId: 123,
      printOnPos: false,
    });
    expect(buildGetnetC2CPayload('RETURN', base, { authorizationCode: 'XZ123456', amount: 1500 })).toMatchObject({
      command: 108,
      authorizationCode: 'XZ123456',
      amount: 1500,
    });
    expect(buildGetnetC2CPayload('DUPLICATE', base, { operationId: 123 }).operationId).toBe(123);
    expect(buildGetnetC2CPayload('GET_TRANSACTION', base, { idPosTxs: '9957' }).idPosTxs).toBe('9957');
    expect(buildGetnetC2CPayload('C2C_MODE', base, { c2cMode: true })).toMatchObject({ command: 129, c2cMode: true });
    expect(buildGetnetC2CPayload('C2C_MODE', base, { c2cMode: false })).toMatchObject({ command: 129, c2cMode: false });
  });

  it('redacts credentials and card evidence while keeping operation fields', () => {
    const sanitized = sanitizeGetnetC2CValue({
      Authorization: 'Bearer top-secret-token',
      accessToken: 'other-secret',
      last4Digits: '5496',
      operationId: 60,
      responseCode: 0,
    }) as Record<string, unknown>;

    expect(sanitized.Authorization).toBe('[REDACTED]');
    expect(sanitized.accessToken).toBe('[REDACTED]');
    expect(sanitized.last4Digits).toBe('5496');
    expect(sanitized.operationId).toBe(60);
    expect(sanitized.responseCode).toBe(0);
  });
});
