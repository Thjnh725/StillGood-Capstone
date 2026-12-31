export type Raw = Record<string, unknown>;

export const raw = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
export const str = (v: unknown): string => (v == null ? '' : String(v));
export const num = (v: unknown): number => Number(v) || 0;
export const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(raw) : []);
