export interface TcgQuality {
  name: string;
  code: string;
  active: boolean;
}

export const DEFAULT_TCG_QUALITIES: TcgQuality[] = [
  { name: 'Near Mint', code: 'NM', active: true },
  { name: 'Lightly Played', code: 'LP', active: true },
  { name: 'Moderately Played', code: 'MP', active: true },
  { name: 'Heavily Played', code: 'HP', active: true },
  { name: 'Damaged', code: 'DMG', active: true },
];

export function validateTcgQualities(input: unknown): TcgQuality[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 30) return null;

  const qualities: TcgQuality[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const value = item as Record<string, unknown>;
    const name = typeof value.name === 'string' ? value.name.trim() : '';
    const code = typeof value.code === 'string' ? value.code.trim().toUpperCase() : '';
    if (!name || name.length > 40 || !/^[A-Z0-9][A-Z0-9_-]{0,11}$/.test(code)) return null;
    if (typeof value.active !== 'boolean') return null;
    qualities.push({ name, code, active: value.active });
  }

  const codes = qualities.map(({ code }) => code);
  const names = qualities.map(({ name }) => name.toLocaleLowerCase('es'));
  if (new Set(codes).size !== codes.length || new Set(names).size !== names.length) return null;

  return qualities;
}
