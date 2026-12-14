// Contract test: the wizard orchestration (src/wizard/index.ts) drives the UI by querying markup with
// the selectors in WIZARD_SELECTORS. The logic tests use synthetic fixtures, so they can't notice when
// a real component renames a class/attribute — this file mounts the actual components and asserts each
// selector still resolves, turning silent tour breakage into a failing test.
import { mount } from '@vue/test-utils';
import { driver } from 'driver.js';
import PrimeVue from 'primevue/config';
import PvSelect from 'primevue/select';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import TaskPicker from '@/components/assignments/TaskPicker.vue';
import VariantCard from '@/components/assignments/VariantCard.vue';
import Footer from '@/components/Footer.vue';
import { languageOptions } from '@/translations/i18n';
import { WIZARD_SELECTORS as S } from './index';

vi.mock('@/store/auth', () => ({
  useAuthStore: () => ({ isUserSuperAdmin: () => true }),
}));

vi.mock('primevue/usetoast', () => ({ useToast: () => ({ add: vi.fn() }) }));
vi.mock('primevue/useconfirm', () => ({ useConfirm: () => ({ require: vi.fn() }) }));

vi.mock('@/components/assignments/EditVariantDialog.vue', () => ({
  default: {
    name: 'EditVariantDialog',
    props: ['assessment', 'updateVariant', 'preExistingAssessmentInfo'],
    template: '<div data-testid="edit-variant-dialog" />',
  },
}));

vi.mock('vue-draggable-next', () => ({
  VueDraggableNext: {
    name: 'VueDraggableNext',
    props: ['move', 'list', 'modelValue', 'group', 'sort'],
    emits: ['add', 'update:modelValue'],
    template: '<div class="draggable-stub"><slot /></div>',
  },
}));

type Variant = {
  id: string;
  task: { id: string; name: string; image: string };
  variant: { name: string; displayName: string; registered: boolean; params: { language: string } };
};

const makeVariant = (id: string, taskName: string): Variant => ({
  id,
  task: { id: `${id}-task`, name: taskName, image: '/task.png' },
  variant: {
    name: `${id}-internal`,
    displayName: `${taskName} variant`,
    registered: true,
    params: { language: 'en-US' },
  },
});

const primevue = {
  plugins: [PrimeVue],
  directives: { tooltip: { mounted() {}, updated() {} }, ripple: { mounted() {}, updated() {} } },
};

const mountVariantCard = (hasControls: boolean, variant = makeVariant('v1', 'Math')) =>
  mount(VariantCard, {
    global: primevue,
    props: { variant, hasControls, updateVariant: vi.fn(), preExistingAssessmentInfo: [] },
  });

const originalLanguages = { ...languageOptions };

beforeEach(() => {
  for (const key of Object.keys(languageOptions)) delete languageOptions[key];
  Object.assign(languageOptions, {
    'en-US': { languageMenu: 'English', languageTaskPicker: 'English (United States)' },
  });
});

afterAll(() => {
  for (const key of Object.keys(languageOptions)) delete languageOptions[key];
  Object.assign(languageOptions, originalLanguages);
});

describe('wizard selector contract', () => {
  describe('VariantCard.vue', () => {
    it('renders the picker chevron and task name in select mode', () => {
      const wrapper = mountVariantCard(false);
      expect(wrapper.find(S.variantCard).exists()).toBe(true);
      expect(wrapper.find(S.taskSelect).exists()).toBe(true);
      expect(wrapper.find(S.variantName).text()).toContain('Math');
      wrapper.unmount();
    });

    it('renders the remove control in controls mode', () => {
      const wrapper = mountVariantCard(true);
      expect(wrapper.find(S.variantRemove).exists()).toBe(true);
      wrapper.unmount();
    });
  });

  describe('TaskPicker.vue', () => {
    it('renders the picker, task groups, and task names', () => {
      const wrapper = mount(TaskPicker, {
        global: primevue,
        props: {
          allVariants: { 'math-task': [makeVariant('v1', 'Math')] },
          inputVariants: [],
          preExistingAssessmentInfo: [],
        },
      });

      expect(wrapper.find(S.taskPicker).exists()).toBe(true);
      expect(wrapper.find(S.selectedTasks).exists()).toBe(true);
      const group = wrapper.find(`${S.taskPicker} ${S.taskGroup}`);
      expect(group.exists()).toBe(true);
      expect(group.find(S.taskName).text()).toContain('Math');
      expect(group.find(S.taskSelect).exists()).toBe(true);
      wrapper.unmount();
    });

    it('places a selected variant card under the selected-tasks panel', async () => {
      const wrapper = mount(TaskPicker, {
        global: primevue,
        props: {
          allVariants: { 'math-task': [makeVariant('v1', 'Math')] },
          inputVariants: [],
          preExistingAssessmentInfo: [],
        },
      });

      await wrapper.find(`${S.taskPicker} ${S.taskGroup} ${S.taskSelect}`).trigger('click');
      await nextTick();

      // The exact compound lookup selectedTaskCard() relies on.
      const card = wrapper.find(`${S.selectedTasks} ${S.variantCard}`);
      expect(card.exists()).toBe(true);
      expect(card.find(S.variantName).text()).toContain('Math');
      wrapper.unmount();
    });
  });

  describe('Footer.vue', () => {
    it('renders footer.footer', () => {
      const wrapper = mount(Footer, {
        global: { ...primevue, stubs: { 'router-link': { template: '<a><slot /></a>' } } },
      });
      expect(wrapper.find(S.footer).exists()).toBe(true);
      wrapper.unmount();
    });
  });

  describe('third-party internals', () => {
    it('PrimeVue Select renders options with the option class', async () => {
      const wrapper = mount(PvSelect, {
        attachTo: document.body,
        global: primevue,
        props: { options: [{ name: 'English', value: 'en-US' }], optionLabel: 'name', optionValue: 'value' },
      });

      await wrapper.find('.p-select').trigger('click');
      await nextTick();

      expect(document.querySelector(S.selectOption)).not.toBeNull();
      wrapper.unmount();
    });

    it('driver.js renders the popover element', () => {
      const tour = driver({ steps: [{ popover: { title: 'Contract' } }] });
      tour.drive();

      expect(document.querySelector(S.popover)).not.toBeNull();
      tour.destroy();
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
  });
});
