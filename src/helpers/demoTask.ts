export const EXCLUDED_DEMO_TASKS = ['sre', 'swr', 'pa', 'levante-sre', 'levante-swr', 'levante-pa'] as const;

export interface DemoVariant {
  id: string;
  params: Record<string, unknown>;
}

export type DemoVariantChoice<T extends DemoVariant> = { mode: 'launch'; variant: T } | { mode: 'menu'; variants: T[] };

export type DemoQueryValue = string | number | boolean | null | undefined | Array<string | null>;
export type DemoQuery = Record<string, DemoQueryValue>;

const BLOCKED_QUERY_KEYS = new Set(['demoMode', 'dev', 'taskName', 'lng']);

export function isExcludedDemoTask(taskId: string): boolean {
  return (EXCLUDED_DEMO_TASKS as readonly string[]).includes(taskId);
}

export function normalizeDemoLanguage(value: unknown): string {
  if (typeof value !== 'string') return '';
  const lower = value.toLowerCase();
  if (lower === 'en') return 'en-us';
  if (lower === 'es') return 'es-co';
  if (lower === 'de') return 'de-de';
  return lower;
}

function languagesMatch(variantLanguage: unknown, lng: string): boolean {
  const normalizedVariant = normalizeDemoLanguage(variantLanguage);
  if (!normalizedVariant || normalizedVariant === 'all languages') return false;
  return normalizedVariant === normalizeDemoLanguage(lng);
}

export function selectDemoVariants<T extends DemoVariant>(
  variants: T[],
  lng: string | null | undefined,
): DemoVariantChoice<T> {
  if (!lng) return { mode: 'menu', variants };

  const matches = variants.filter((variant) => languagesMatch(variant.params.language, lng));
  if (matches.length === 1) return { mode: 'launch', variant: matches[0] };
  if (matches.length > 1) return { mode: 'menu', variants: matches };
  return { mode: 'menu', variants };
}

function coerceQueryValue(value: string): string | number {
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function queryOverrides(query: DemoQuery): Record<string, unknown> {
  const overrides: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(query)) {
    if (BLOCKED_QUERY_KEYS.has(key) || value === undefined || value === null) continue;
    const raw = Array.isArray(value) ? value.find((item) => item !== null) : value;
    if (raw === undefined) continue;
    overrides[key] = typeof raw === 'string' ? coerceQueryValue(raw) : raw;
  }
  return overrides;
}

export function buildDemoGameParams(
  variantParams: Record<string, unknown>,
  query: DemoQuery,
  options: { dev: boolean; taskName: string },
): Record<string, unknown> {
  const { age, ...rest } = variantParams;
  return {
    age: age ?? 5,
    ...rest,
    ...queryOverrides(query),
    demoMode: true,
    dev: options.dev,
    taskName: options.taskName,
  };
}
