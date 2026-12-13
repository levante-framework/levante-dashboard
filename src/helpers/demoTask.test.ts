import { describe, expect, it } from 'vitest';
import { buildDemoGameParams, type DemoVariant, isExcludedDemoTask, selectDemoVariants } from './demoTask';

const spanish: DemoVariant = { id: 'es', params: { language: 'es-CO', age: 7 } };
const english: DemoVariant = { id: 'en', params: { language: 'en-US' } };
const englishOther: DemoVariant = { id: 'en-2', params: { language: 'en', name: 'short' } };
const allLanguages: DemoVariant = { id: 'all', params: { language: 'all languages' } };

describe('isExcludedDemoTask', () => {
  it('matches the six tasks that have their own demo links', () => {
    for (const taskId of ['sre', 'swr', 'pa', 'levante-sre', 'levante-swr', 'levante-pa']) {
      expect(isExcludedDemoTask(taskId)).toBe(true);
    }
  });

  it('does not match a core task', () => {
    expect(isExcludedDemoTask('egma-math')).toBe(false);
  });
});

describe('selectDemoVariants', () => {
  const variants = [spanish, english, englishOther, allLanguages];

  it('launches the one variant that matches, including a legacy language code', () => {
    expect(selectDemoVariants(variants, 'es-CO')).toEqual({ mode: 'launch', variant: spanish });
    expect(selectDemoVariants(variants, 'ES')).toEqual({ mode: 'launch', variant: spanish });
  });

  it('does not treat all languages as a match', () => {
    expect(selectDemoVariants([allLanguages], 'en-US')).toEqual({ mode: 'menu', variants: [allLanguages] });
  });

  it('shows every registered variant when lng is missing or matches nothing', () => {
    expect(selectDemoVariants(variants, undefined)).toEqual({ mode: 'menu', variants });
    expect(selectDemoVariants(variants, 'fr-FR')).toEqual({ mode: 'menu', variants });
  });

  it('limits the menu to several matches', () => {
    expect(selectDemoVariants(variants, 'en-US')).toEqual({
      mode: 'menu',
      variants: [english, englishOther],
    });
  });
});

describe('buildDemoGameParams', () => {
  const options = { dev: false, taskName: 'egma-math' };

  it('starts at age 5, then lets the variant age and the URL age replace it', () => {
    expect(buildDemoGameParams({}, {}, options).age).toBe(5);
    expect(buildDemoGameParams({ age: null }, {}, options).age).toBe(5);
    expect(buildDemoGameParams({ age: 7 }, {}, options).age).toBe(7);
    expect(buildDemoGameParams({ age: 7 }, { age: '8' }, options).age).toBe(8);
    expect(buildDemoGameParams({ age: null }, { age: '8' }, options).age).toBe(8);
  });

  it('applies a numeric URL override and ignores demoMode, dev, taskName, and lng', () => {
    expect(
      buildDemoGameParams(
        { language: 'es-CO' },
        { trials: '3', demoMode: 'false', dev: 'true', taskName: 'other', lng: 'es-CO' },
        options,
      ),
    ).toEqual({
      age: 5,
      language: 'es-CO',
      trials: 3,
      demoMode: true,
      dev: false,
      taskName: 'egma-math',
    });
  });

  it('uses the dev flag it was given', () => {
    expect(buildDemoGameParams({}, {}, { dev: true, taskName: 'egma-math' }).dev).toBe(true);
  });
});
