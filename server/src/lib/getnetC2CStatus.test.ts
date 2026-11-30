import { describe, expect, it } from 'vitest';
import { parseGetnetC2CStatus } from './getnetC2CStatus.js';

describe('Getnet C2C status parsing', () => {
  it('recognizes an approved nested C2C response', () => {
    expect(parseGetnetC2CStatus({
      code: 1,
      status: 'OK',
      data: {
        response: {
          responseCode: 0,
          responseMessage: 'Aprobada',
        },
      },
    })).toBe('APPROVED');
  });

  it('recognizes declined and pending C2C responses', () => {
    expect(parseGetnetC2CStatus({
      data: { response: { responseCode: 51, responseMessage: 'Rechazada' } },
    })).toBe('DECLINED');
    expect(parseGetnetC2CStatus({
      code: 1,
      status: 'PENDING',
      data: { response: {} },
    })).toBe('PENDING');
  });
});
