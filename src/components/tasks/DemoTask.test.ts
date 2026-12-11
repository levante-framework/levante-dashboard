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

async function mountDemo(path: string, attachTo?: HTMLElement) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/demo/:taskId', name: 'DemoTask', component: DemoTask, props: true }],
  });
  await router.push(path);
  await router.isReady();
  const taskId = path.split('?')[0].split('/').pop() ?? '';
  const wrapper = mount(DemoTask, {
    props: { taskId },
    ...(attachTo ? { attachTo } : {}),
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

  it('shows the finished screen after the game closes', async () => {
    const jsPsych = { opts: { display_element: undefined as Element | undefined } };
    (window as Window & { initJsPsych?: typeof jsPsych }).initJsPsych = jsPsych;
    run.mockImplementation(async () => {
      const display = jsPsych.opts.display_element;
      if (!(display instanceof HTMLElement)) throw new Error('missing display');
      display.innerHTML = '<div class="jspsych-content-wrapper"><button>Exit</button></div>';
    });
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('es', 'es-CO', 'Spanish')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=es-CO', document.body);
    try {
      expect(wrapper.text()).toContain('This demo is finished.');
      expect(wrapper.get('#jspsych-target').isVisible()).toBe(false);
      expect(document.body.querySelector(':scope > .jspsych-content-wrapper')).toBeNull();
      expect(jsPsych.opts.display_element).toBeUndefined();
    } finally {
      wrapper.unmount();
      delete (window as Window & { initJsPsych?: typeof jsPsych }).initJsPsych;
    }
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
    expect(abort).toHaveBeenCalledOnce();
  });

  it('removes the loading container when the logo is hidden', async () => {
    let parent: HTMLElement | null = null;
    run.mockImplementation(async () => {
      parent = document.createElement('div');
      const logo = document.createElement('div');
      logo.id = 'levante-logo-loading';
      parent.appendChild(logo);
      document.body.appendChild(parent);
      await Promise.resolve();
      logo.remove();
      await Promise.resolve();
    });
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('en', 'en', 'English')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=en');

    expect(wrapper.text()).toContain('This demo is finished.');
    expect(parent).not.toBeNull();
    expect(document.body.contains(parent)).toBe(false);
  });

  it('removes the loading container when the page is left', async () => {
    let parent: HTMLElement | null = null;
    run.mockImplementation(
      () =>
        new Promise(() => {
          parent = document.createElement('div');
          const logo = document.createElement('div');
          logo.id = 'levante-logo-loading';
          parent.appendChild(logo);
          document.body.appendChild(parent);
        }),
    );
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('en', 'en', 'English')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math?lng=en');
    expect(document.body.contains(parent)).toBe(true);

    wrapper.unmount();

    expect(document.body.contains(parent)).toBe(false);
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

  it('does not label an unrecognized language as English', async () => {
    vi.mocked(getDocs).mockResolvedValue({
      docs: [variantDoc('all', 'all languages', 'Survey'), variantDoc('en', 'en-US', 'English short')],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math');
    const cards = wrapper.findAll('button');

    expect(cards).toHaveLength(2);
    expect(cards[0].text()).toContain('egma-math');
    expect(cards[0].text()).toContain('all languages');
    expect(cards[0].text()).not.toContain('Math');
    expect(cards[0].text()).not.toContain('Numbers');
    expect(cards[0].text()).not.toContain('English');
    expect(cards[0].text()).not.toContain('Survey');
    expect(cards[1].text()).toContain('Math');
    expect(cards[1].text()).toContain('Numbers');
    expect(cards[1].text()).toContain('English');
    expect(cards[1].text()).not.toContain('English short');
    expect(vi.mocked(i18nModule.loadTranslations).mock.calls.map((call) => call[0])).toEqual(['en-US']);
  });

  it('maps a legacy es variant to es-CO', async () => {
    for (const key of Object.keys(languageOptions)) delete languageOptions[key];
    languageOptions['es-AR'] = { languageMenu: 'Spanish (Argentina)', languageTaskPicker: 'Spanish (Argentina)' };
    languageOptions['es-CO'] = { languageMenu: 'Spanish (Colombia)', languageTaskPicker: 'Spanish (Colombia)' };
    i18n.global.setLocaleMessage('es-AR', {
      gameTabs: { egmaMathName: 'Argentina', egmaMathDescription: 'Buenos Aires' },
    });
    i18n.global.setLocaleMessage('es-CO', {
      gameTabs: { egmaMathName: 'Colombia', egmaMathDescription: 'Bogotá' },
    });
    vi.mocked(getDocs).mockResolvedValue({
      docs: [
        variantDoc('legacy', 'es', 'legacy'),
        variantDoc('ar', 'es-AR', 'argentina'),
        variantDoc('mx', 'es-MX', 'mexico'),
      ],
    } as never);

    const wrapper = await mountDemo('/demo/egma-math');
    const cards = wrapper.findAll('button');

    expect(cards).toHaveLength(3);
    expect(cards[0].text()).toContain('Colombia');
    expect(cards[0].text()).toContain('Bogotá');
    expect(cards[0].text()).toContain('Spanish (Colombia)');
    expect(cards[0].text()).not.toContain('Argentina');
    expect(cards[1].text()).toContain('Argentina');
    expect(cards[1].text()).toContain('Spanish (Argentina)');
    expect(cards[2].text()).toContain('egma-math');
    expect(cards[2].text()).toContain('es-MX');
    expect(cards[2].text()).not.toContain('Argentina');
    expect(cards[2].text()).not.toContain('Colombia');
    expect(vi.mocked(i18nModule.loadTranslations).mock.calls.map((call) => call[0])).toEqual(['es-CO', 'es-AR']);
  });
});
