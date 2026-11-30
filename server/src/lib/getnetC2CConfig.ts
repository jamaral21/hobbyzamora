export interface GetnetC2CConfig {
  clientId: string;
  clientSecret: string;
  terminalId: string;
  branchId: number;
  serialNumber: string;
}

export function isGetnetC2CConfigured(config: GetnetC2CConfig): boolean {
  return Boolean(
    config.clientId.trim()
    && config.clientSecret.trim()
    && config.terminalId.trim()
    && config.branchId > 0
    && config.serialNumber.trim()
  );
}