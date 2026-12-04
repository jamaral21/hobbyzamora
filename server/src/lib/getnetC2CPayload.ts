export type GetnetC2CAction = 'POLL' | 'REFUND' | 'CLOSE' | 'DETAILS' | 'RETURN' | 'DUPLICATE' | 'GET_TRANSACTION' | 'C2C_MODE';

export interface GetnetC2CBasePayload {
  idTerminal: string;
  idSucursal: number;
  serialNumber: string;
  printOnPos: boolean;
  customId?: string;
  softwareName: 'HobbyZamora POS';
  softwareVersion: '1.0.0';
}

export function buildGetnetC2CPayload(
  action: GetnetC2CAction,
  base: GetnetC2CBasePayload,
  options: {
    operationId?: number;
    authorizationCode?: string;
    amount?: number;
    idPosTxs?: string;
    c2cMode?: boolean;
  } = {},
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...base };

  switch (action) {
    case 'POLL':
      payload.command = 106;
      break;
    case 'REFUND':
      payload.command = 102;
      payload.operationId = options.operationId;
      break;
    case 'CLOSE':
      payload.command = 103;
      break;
    case 'DETAILS':
      payload.command = 105;
      break;
    case 'RETURN':
      payload.command = 108;
      payload.authorizationCode = options.authorizationCode;
      payload.amount = options.amount;
      break;
    case 'DUPLICATE':
      payload.command = 109;
      payload.operationId = options.operationId;
      break;
    case 'GET_TRANSACTION':
      payload.command = 99;
      payload.idPosTxs = options.idPosTxs;
      break;
    case 'C2C_MODE':
      payload.command = 129;
      payload.c2cMode = options.c2cMode;
      break;
  }

  return payload;
}

export function sanitizeGetnetC2CValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeGetnetC2CValue(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).slice(0, 80).map(([key, item]) => {
        if (/token|secret|authorization|pan|cardnumber/i.test(key)) return [key, '[REDACTED]'];
        if (/last4digits/i.test(key)) return [key, String(item).slice(-4)];
        return [key, sanitizeGetnetC2CValue(item, depth + 1)];
      }),
    );
  }
  return typeof value === 'string' ? value.slice(0, 2000) : value;
}
