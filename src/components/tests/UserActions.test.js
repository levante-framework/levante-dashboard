import * as VueQuery from '@tanstack/vue-query';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import PvButton from 'primevue/button';
import PrimeVue from 'primevue/config';
import PvSelect from 'primevue/select';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import UserActions from '@/components/UserActions.vue';
import { useLevanteStore } from '@/store/levante';

vi.mock('@/composables/queries/useUserClaimsQuery', () => ({
  default: vi.fn(() => ({
    data: ref({
      //
    }),
  })),
}));

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: {
    en: {
      navBar: {
        signOut: 'Sign Out',
      },
    },
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('UserActions', () => {
  it('should redirect user to Freshdesk ticket template after selecting Report an Issue in the dropdown', async () => {
    const windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => {});

    const wrapper = mount(UserActions, {
      global: {
        plugins: [VueQuery.VueQueryPlugin, PrimeVue, i18n],
        components: {
          PvButton,
          PvSelect,
        },
      },
    });

    const selects = wrapper.findAllComponents(PvSelect);
    const helpSelect = selects[0];

    helpSelect.vm.$emit('change', { value: 'reportAnIssue' });

    expect(windowOpenSpy).toHaveBeenCalledWith('https://levante-support.freshdesk.com/support/tickets/new', '_blank');
  });

  const mountUserActions = () =>
    mount(UserActions, {
      global: {
        plugins: [VueQuery.VueQueryPlugin, PrimeVue, i18n],
        components: { PvButton, PvSelect },
      },
    });

  it('hides the wizard button when there are no wizard steps', () => {
    const wrapper = mountUserActions();

    expect(wrapper.find('[data-wizard="wizard-button"]').exists()).toBe(false);
  });

  it('shows the wizard button when wizard steps are present', async () => {
    const wrapper = mountUserActions();
    useLevanteStore().setWizardSteps([{ element: '[data-wizard="home-admin"]', popover: { title: 'Welcome' } }]);
    await nextTick();

    expect(wrapper.find('[data-wizard="wizard-button"]').exists()).toBe(true);
  });
});
