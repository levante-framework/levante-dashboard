import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTranslations, i18n, loadTranslations } from './i18n';

describe('loadTranslations', () => {
  const dirBefore = document.documentElement.getAttribute('dir');

  afterEach(() => {
    vi.unstubAllGlobals();
    if (dirBefore === null) document.documentElement.removeAttribute('dir');
    else document.documentElement.setAttribute('dir', dirBefore);
  });

  it('stores the locale strings without changing the page direction', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ gameTabs: { egmaMathName: 'Math' } }),
      }),
    );

    await loadTranslations('es-CO');

    expect(document.documentElement.getAttribute('dir')).toBe(dirBefore);
    expect(i18n.global.getLocaleMessage('es-CO')).toMatchObject({
      gameTabs: { egmaMathName: 'Math' },
    });
  });

  it('still sets the page direction from getTranslations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      }),
    );

    await getTranslations('de-DE');

    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
  });
});
