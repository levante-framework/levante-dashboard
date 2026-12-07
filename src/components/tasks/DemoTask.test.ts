import { flushPromises, mount } from '@vue/test-utils';
import { getDoc, getDocs } from 'firebase/firestore';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import * as i18nModule from '@/translations/i18n';
import { i18n, languageOptions } from '@/translations/i18n';
import DemoTask from './DemoTask.vue';

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
}));

vi.mock('@/firebase/Service', () => ({
  FirebaseService: { db: {}, initialize: vi.fn() },
}));
vi.mock('../../../firebase.json', () => ({ default: { emulators: {} } }));

const coreTasksMock = vi.hoisted(() => ({
  pending: null as Promise<void> | null,
  TaskLauncher: vi.fn(),
}));

vi.mock('@levante-framework/core-tasks', async () => {
  if (coreTasksMock.pending) await coreTasksMock.pending;
  return { TaskLauncher: coreTasksMock.TaskLauncher };
});

const run = vi.fn().mockResolvedValue(undefined);
const abort = vi.fn();

function variantDoc(id: string, language: string, name: string) {
  return {
    id,
    data: () => ({
      registered: true,
      name,
      params: { language },
    }),
  };
}

async function mountDemo(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/demo/:taskId', name: 'DemoTask', component: DemoTask, props: true }],
  });
  await router.push(path);
  await router.isReady();
  const taskId = path.split('?')[0].split('/').pop() ?? '';
  const wrapper = mount(DemoTask, {
    props: { taskId },
    global: { plugins: [router] },
  });
  await flushPromises();
  return wrapper;
}

describe('DemoTask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(i18nModule, 'loadTranslations').mockResolvedValue(true);
    run.mockResolvedValue(undefined);
    abort.mockReset();
    coreTasksMock.TaskLauncher.mockImplementation(() => ({ run, abort }));
    vi.mocked(getDoc).mockResolvedValue({ data: () => ({ image: 'thumb.png', registered: true }) } as never);
    languageOptions['es-CO'] = { languageMenu: 'Spanish', languageTaskPicker: 'Spanish' };
    languageOptions['en-US'] = { languageMenu: 'English', languageTaskPicker: 'English' };
    i18n.global.setLocaleMessage('es-CO', {
      gameTabs: { egmaMathName: 'Matemáticas', egmaMathDescription: 'Números' },
    });
    i18n.global.setLocaleMessage('en-US', {
      gameTabs: { egmaMathName: 'Math', egmaMathDescription: 'Numbers' },
    });
  });

  it('does not start the task when the page is left before it loads', async () => {
    let releaseImport = () => {};
    coreTasksMock.pending = new Promise<void>((resolve) => {
      releaseImport = resolve;
    });
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('es', 'es-CO', 'Spanish')],
    } as never);

    try {
      const wrapper = await mountDemo('/demo/egma-math?lng=es-CO');
      expect(wrapper.get('#jspsych-target').isVisible()).toBe(true);

      wrapper.unmount();
      releaseImport();
      await flushPromises();

      expect(coreTasksMock.TaskLauncher).not.toHaveBeenCalled();
    } finally {
      releaseImport();
      coreTasksMock.pending = null;
    }
  });

  it('does not read or launch any of the six excluded tasks', async () => {
    for (const taskId of ['sre', 'swr', 'pa', 'levante-sre', 'levante-swr', 'levante-pa']) {
      vi.mocked(getDoc).mockClear();
      vi.mocked(getDocs).mockClear();
      coreTasksMock.TaskLauncher.mockClear();

      const wrapper = await mountDemo(`/demo/${taskId}`);

      expect(wrapper.text()).toContain('This demo is not available.');
      expect(getDoc).not.toHaveBeenCalled();
      expect(getDocs).not.toHaveBeenCalled();
      expect(coreTasksMock.TaskLauncher).not.toHaveBeenCalled();
      wrapper.unmount();
    }
  });

  it('launches the one matching variant without showing the menu', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('es', 'es-CO', 'Spanish')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=es-CO');

    expect(wrapper.text()).toContain('This demo is finished.');
    expect(wrapper.find('button').exists()).toBe(false);
    expect(coreTasksMock.TaskLauncher).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ demoMode: true, taskName: 'egma-math', language: 'es-CO', age: 5 }),
      {},
      expect.anything(),
    );
  });

  it('removes the task loading logo when launch fails', async () => {
    run.mockImplementation(async () => {
      const parent = document.createElement('div');
      const logo = document.createElement('div');
      logo.id = 'levante-logo-loading';
      parent.appendChild(logo);
      document.body.appendChild(parent);
      throw new Error('no task');
    });
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('en', 'en', 'English')],
    } as never);

    const wrapper = await mountDemo('/demo/MEFS?lng=en');

    expect(wrapper.text()).toContain('This demo could not be opened.');
    expect(document.getElementById('levante-logo-loading')).toBeNull();
  });

  it('stops the task when the page is left', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('es', 'es-CO', 'Spanish')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=es-CO');
    wrapper.unmount();

    expect(abort).toHaveBeenCalledOnce();
  });

  it('shows a tile per registered variant and launches the clicked one', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('es', 'es-CO', 'Spanish'), variantDoc('en', 'en-US', 'English short')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math');

    expect(wrapper.text()).toContain('Matemáticas');
    expect(wrapper.text()).toContain('Números');
    expect(wrapper.text()).toContain('Math');
    expect(wrapper.text()).toContain('Numbers');
    expect(wrapper.text()).toContain('Spanish');
    expect(wrapper.text()).toContain('English');

    await wrapper.findAll('button')[1].trigger('click');
    await flushPromises();

    expect(coreTasksMock.TaskLauncher).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ language: 'en-US', taskName: 'egma-math' }),
      {},
      expect.anything(),
    );
  });

  it('shows the variant name when several tiles share a language', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [
        variantDoc('en', 'en-US', 'North America'),
        variantDoc('en-2', 'en', 'short'),
        variantDoc('es', 'es-CO', 'Spanish'),
      ],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=en-US');

    expect(wrapper.findAll('button')).toHaveLength(2);
    expect(wrapper.text()).toContain('Math');
    expect(wrapper.text()).toContain('Numbers');
    expect(wrapper.text()).toContain('North America');
    expect(wrapper.text()).toContain('short');
    expect(wrapper.text()).not.toContain('Matemáticas');
  });
});
