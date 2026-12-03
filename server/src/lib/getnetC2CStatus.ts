export type GetnetC2CStatus = 'APPROVED' | 'DECLINED' | 'PENDING';

export function parseGetnetC2CStatus(payload: any): GetnetC2CStatus {
  if (payload?.code === 2 || payload?.code === '2') {
    return 'PENDING';
  }

  const nestedResponse = payload?.data?.response ?? payload?.response ?? null;
  if (nestedResponse?.responseCode !== undefined && nestedResponse?.responseCode !== null) {
    const responseCode = String(nestedResponse.responseCode);
    if (responseCode === '0' || responseCode === '00') return 'APPROVED';
    return 'DECLINED';
  }

  const candidateValues = [
    payload?.status,
    payload?.txStatus,
    payload?.transactionStatus,
    payload?.result,
    payload?.message,
    payload?.description,
    payload?.response?.status,
    payload?.response?.description,
    payload?.response?.responseMessage,
    payload?.data?.status,
    payload?.data?.message,
    payload?.data?.response?.status,
    payload?.data?.response?.description,
    payload?.data?.response?.responseMessage,
  ]
    .filter((value) => value !== undefined && value !== null)
    .map((value) => String(value).toUpperCase());

  const responseCodeValues = [
    payload?.responseCode,
    payload?.statusCode,
    payload?.data?.responseCode,
    payload?.data?.response?.responseCode,
  ]
    .filter((value) => value !== undefined && value !== null)
    .map((value) => String(value));

  if (responseCodeValues.some((code) => code === '0' || code === '00')) {
    return 'APPROVED';
  }

  if (candidateValues.some((value) => value.includes('APPROV') || value.includes('APROB') || value.includes('AUTORIZ') || value.includes('SUCCESS') || value.includes('EXITOS'))) {
    return 'APPROVED';
  }

  if (responseCodeValues.some((code) => ['1006', '2001', '2003'].includes(code))) {
    return 'DECLINED';
  }

  if (candidateValues.some((value) => value.includes('DECLIN') || value.includes('RECHAZ') || value.includes('ERROR') || value.includes('CANCEL') || value.includes('DENEG'))) {
    return 'DECLINED';
  }

  return 'PENDING';
}
