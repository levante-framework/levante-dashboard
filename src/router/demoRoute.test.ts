import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import router from '@/router';

describe('demo route', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await router.push('/login');
    await router.isReady();
  });

  it('opens /demo/:taskId while signed out', async () => {
    await router.push('/demo/egma-math');
    await router.isReady();

    expect(router.currentRoute.value.name).toBe('DemoTask');
    expect(router.currentRoute.value.params.taskId).toBe('egma-math');
  });
});
