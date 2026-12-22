import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import Login from '@/pages/Login.vue';

const authRefs = vi.hoisted(() => ({}));

const captured = vi.hoisted(() => ({
  logInWithEmailAndPassword: [],
  initiateLoginWithEmailLink: [],
  googlePopupCalls: 0,
  googleRedirectCalls: 0,
  resetPasswordEmails: [],
  routerPushes: [],
  routerReplaces: [],
  confirmRequests: [],
  toasts: [],
}));

const routeState = vi.hoisted(() => ({ query: {} }));

const mobileState = vi.hoisted(() => ({ isMobile: false }));

const authState = vi.hoisted(() => ({ userId: null }));

const utilsMocks = vi.hoisted(() => ({
  fetchDocById: vi.fn(),
  getIdTokenClaims: vi.fn(),
}));

const emailLinkState = vi.hoisted(() => ({ rejectWith: null }));
const passwordLoginState = vi.hoisted(() => ({ rejectWith: null }));

const loggerErrors = vi.hoisted(() => []);
const loggerUserMistakes = vi.hoisted(() => []);

vi.mock('@/logger', () => ({
  logger: {
    error: (...args) => {
      loggerErrors.push(args);
    },
    userMistake: (...args) => {
      loggerUserMistakes.push(args);
    },
  },
}));

vi.mock('pinia', async (importOriginal) => {
  const actual = await importOriginal();
  const { ref } = await import('vue');

  Object.assign(authRefs, {
    spinner: ref(false),
    routeToProfile: ref(false),
    ssoProvider: ref(null),
    userClaims: ref(null),
    roarfirekit: ref(null),
  });

  return {
    ...actual,
    storeToRefs: () => ({
      spinner: authRefs.spinner,
      routeToProfile: authRefs.routeToProfile,
      ssoProvider: authRefs.ssoProvider,
      userClaims: authRefs.userClaims,
      roarfirekit: authRefs.roarfirekit,
    }),
  };
});

vi.mock('primevue/useconfirm', () => ({
  useConfirm: () => ({
    require: (options) => {
      captured.confirmRequests.push(options);
    },
  }),
}));

vi.mock('primevue/usetoast', () => ({
  useToast: () => ({
    add: (options) => {
      captured.toasts.push(options);
    },
  }),
}));

vi.mock('@/store/auth', () => ({
  useAuthStore: () => ({
    $subscribe: vi.fn(),
    setUserClaims: vi.fn(),
    setUserData: vi.fn(),
    getUserId: () => authState.userId,
    isUserAdmin: () => false,
    isUserSuperAdmin: () => false,
    logInWithEmailAndPassword: (args) => {
      captured.logInWithEmailAndPassword.push(args);
      if (passwordLoginState.rejectWith) return Promise.reject(passwordLoginState.rejectWith);
      return Promise.resolve();
    },
    initiateLoginWithEmailLink: (args) => {
      captured.initiateLoginWithEmailLink.push(args);
      if (emailLinkState.rejectWith) return Promise.reject(emailLinkState.rejectWith);
      return Promise.resolve();
    },
    loginWithGooglePopup: () => {
      captured.googlePopupCalls += 1;
      return Promise.resolve();
    },
    loginWithGoogleRedirect: () => {
      captured.googleRedirectCalls += 1;
      return Promise.resolve();
    },
  }),
}));

vi.mock('@/store/assignments', () => ({
  useAssignmentsStore: () => ({
    setUserAssignments: vi.fn(),
  }),
}));

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
  useRouter: () => ({
    push: (arg) => {
      captured.routerPushes.push(arg);
    },
    replace: (arg) => {
      captured.routerReplaces.push(arg);
    },
  }),
}));

vi.mock('@/constants/routes', () => ({
  APP_ROUTES: {
    HOME: '/',
    SSO: '/sso',
    ACCOUNT_PROFILE: '/profile',
  },
}));

vi.mock('@/helpers', () => ({
  isEmailValid: (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
  isMobileBrowser: () => mobileState.isMobile,
}));

vi.mock('@/helpers/assignments', () => ({
  sortAssignmentsByDateOpened: vi.fn((x) => x),
}));

vi.mock('@/helpers/query/assignments', () => ({
  getUserAssignments: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/helpers/query/utils', () => ({
  fetchDocById: utilsMocks.fetchDocById,
  getIdTokenClaims: utilsMocks.getIdTokenClaims,
}));

vi.mock('@/components/LanguageSelector.vue', () => ({
  default: {
    name: 'LanguageSelector',
    template: '<div class="language-selector-stub" />',
  },
}));

const PvInputTextStub = {
  name: 'PvInputText',
  props: ['modelValue'],
  inheritAttrs: false,
  emits: ['update:modelValue', 'blur', 'keydown', 'keyup'],
  template:
    '<input v-bind="$attrs" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" @blur="$emit(\'blur\')" @keydown="$emit(\'keydown\', $event)" @keyup="$emit(\'keyup\', $event)" />',
};

const PvPasswordStub = {
  name: 'PvPassword',
  props: ['modelValue'],
  inheritAttrs: false,
  emits: ['update:modelValue', 'blur', 'keydown', 'keyup'],
  template:
    '<input v-bind="$attrs" type="password" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" @blur="$emit(\'blur\')" @keydown="$emit(\'keydown\', $event)" @keyup="$emit(\'keyup\', $event)" />',
};

const PvButtonStub = {
  name: 'Button',
  props: ['type', 'disabled', 'label', 'text', 'tabindex'],
  inheritAttrs: false,
  emits: ['click'],
  template:
    '<button :type="type || \'button\'" :disabled="disabled" v-bind="$attrs" @click="$emit(\'click\')"><slot />{{ label }}</button>',
};

describe('Login.vue', () => {
  let wrapper;

  const mountLogin = (options = {}) =>
    mount(Login, {
      global: {
        stubs: {
          AppSpinner: { template: '<div class="app-spinner-stub" />' },
          RoarModal: {
            props: ['isEnabled'],
            template: '<div class="roar-modal-stub" v-if="isEnabled"><slot /><slot name="footer" /></div>',
          },
          InputText: PvInputTextStub,
          Password: PvPasswordStub,
          Button: PvButtonStub,
          Message: { template: '<div class="pv-message-stub"><slot /></div>' },
        },
        mocks: {
          $t: (key) => key,
        },
        ...options.global,
      },
      ...options,
    });

  const switchToResearcherMode = async () => {
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('pageSignIn.researcherLoginBtn'))
      .trigger('click');
    await nextTick();
  };

  const openTroubleLoginModal = async () => {
    await wrapper
      .findAll('small')
      .find((s) => s.text().includes('Trouble logging in?'))
      .trigger('click');
    await nextTick();
  };

  const clickModalButton = async (label) => {
    await wrapper
      .find('.roar-modal-stub')
      .findAll('button')
      .find((b) => b.text().includes(label))
      .trigger('click');
    await nextTick();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mobileState.isMobile = false;
    authState.userId = null;
    utilsMocks.fetchDocById.mockReset().mockResolvedValue({});
    utilsMocks.getIdTokenClaims.mockReset().mockResolvedValue({});
    captured.logInWithEmailAndPassword.length = 0;
    captured.initiateLoginWithEmailLink.length = 0;
    captured.googlePopupCalls = 0;
    captured.googleRedirectCalls = 0;
    captured.resetPasswordEmails.length = 0;
    captured.routerPushes.length = 0;
    captured.routerReplaces.length = 0;
    captured.confirmRequests.length = 0;
    captured.toasts.length = 0;
    routeState.query = {};
    emailLinkState.rejectWith = null;
    passwordLoginState.rejectWith = null;
    loggerErrors.length = 0;
    loggerUserMistakes.length = 0;
    authRefs.spinner.value = false;
    authRefs.routeToProfile.value = false;
    authRefs.ssoProvider.value = null;
    authRefs.userClaims.value = null;
    authRefs.roarfirekit.value = {
      sendPasswordResetEmail: (email) => {
        captured.resetPasswordEmails.push(email);
        return Promise.resolve();
      },
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    wrapper?.unmount();
  });

  it('renders participant mode by default', () => {
    wrapper = mountLogin();
    expect(wrapper.find('.login.login--participant').exists()).toBe(true);
    expect(wrapper.text()).toContain('participant');
  });

  it('switches to researcher mode when the researcher button is clicked', async () => {
    wrapper = mountLogin();
    const buttons = wrapper.findAllComponents(PvButtonStub);
    const researcherBtn = buttons.find((b) => b.text().includes('pageSignIn.researcherLoginBtn'));
    expect(researcherBtn).toBeDefined();
    await researcherBtn.trigger('click');
    await nextTick();
    expect(wrapper.find('.login.login--researcher').exists()).toBe(true);
    expect(wrapper.text()).toContain('Log in to access your dashboard');
  });

  it('switches back to participant mode from researcher mode', async () => {
    wrapper = mountLogin();
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('pageSignIn.researcherLoginBtn'))
      .trigger('click');
    await nextTick();
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('Participant Login'))
      .trigger('click');
    await nextTick();
    expect(wrapper.find('.login.login--participant').exists()).toBe(true);
  });

  it('shows researcher-only links in researcher mode', async () => {
    wrapper = mountLogin();
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('pageSignIn.researcherLoginBtn'))
      .trigger('click');
    await nextTick();
    expect(wrapper.text()).toContain('Trouble logging in?');
    expect(wrapper.text()).toContain('Read login docs');
    expect(wrapper.text()).toContain('Stanford DCC Login');
  });

  it('calls logInWithEmailAndPassword with normalized email when a username is submitted', async () => {
    wrapper = mountLogin();
    await wrapper.find('[data-cy="input-username-email"]').setValue('user.name');
    await wrapper.find('[data-cy="input-password"]').setValue('secret123');
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(captured.logInWithEmailAndPassword).toEqual([
      {
        email: 'user.name@levante.com',
        password: 'secret123',
      },
    ]);
  });

  it('calls logInWithEmailAndPassword with the email as-is when an email is submitted', async () => {
    wrapper = mountLogin();
    await wrapper.find('[data-cy="input-username-email"]').setValue('user.name@example.com');
    await wrapper.find('[data-cy="input-password"]').setValue('secret123');
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(captured.logInWithEmailAndPassword).toEqual([
      {
        email: 'user.name@example.com',
        password: 'secret123',
      },
    ]);
  });

  it('does not call logInWithEmailAndPassword when fields are empty', async () => {
    wrapper = mountLogin();
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(captured.logInWithEmailAndPassword).toHaveLength(0);
  });

  it('records a wrong password as a user mistake and skips Sentry', async () => {
    const wrongPassword = new Error('Firebase: Error (auth/wrong-password).');
    wrongPassword.code = 'auth/wrong-password';
    passwordLoginState.rejectWith = wrongPassword;
    wrapper = mountLogin();
    await wrapper.find('[data-cy="input-username-email"]').setValue('user.name@example.com');
    await wrapper.find('[data-cy="input-password"]').setValue('wrong-password');
    await wrapper.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(wrapper.text()).toContain('Incorrect username/email or password');
    expect(loggerErrors).toHaveLength(0);
    expect(loggerUserMistakes).toEqual([
      [
        'login_incorrect_credentials',
        {
          component: 'Login',
          authCode: 'auth/wrong-password',
        },
      ],
    ]);
  });

  it('initiates email link login from the trouble logging in modal', async () => {
    wrapper = mountLogin();
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('researcher@test.com');
    await clickModalButton('Login Link');
    await flushPromises();
    expect(captured.initiateLoginWithEmailLink).toEqual([{ email: 'researcher@test.com' }]);
    expect(captured.confirmRequests).toHaveLength(1);
    expect(captured.confirmRequests[0].message).toContain('An email to log in with a link');
    expect(captured.confirmRequests[0].accept).toBeUndefined();
    expect(captured.routerPushes).not.toContainEqual({ name: 'Home' });
  });

  it('records an unregistered email link address as a user mistake and skips Sentry', async () => {
    const notRegistered = new Error('That email is not registered.');
    notRegistered.code = 'levante/email-not-registered';
    emailLinkState.rejectWith = notRegistered;
    wrapper = mountLogin();
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('unknown@test.com');
    await clickModalButton('Login Link');
    await flushPromises();
    expect(captured.confirmRequests).toHaveLength(0);
    expect(wrapper.text()).toContain('That email is not registered.');
    expect(loggerErrors).toHaveLength(0);
    expect(loggerUserMistakes).toEqual([
      [
        'trouble_login_unknown_account',
        {
          action: 'loginWithEmailLink',
          component: 'Login',
          authCode: 'levante/email-not-registered',
        },
      ],
    ]);
  });

  it('shows a fallback message and reports to Sentry when the email link request fails unexpectedly', async () => {
    emailLinkState.rejectWith = new Error('network down');
    wrapper = mountLogin();
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('researcher@test.com');
    await clickModalButton('Login Link');
    await flushPromises();
    expect(captured.confirmRequests).toHaveLength(0);
    expect(wrapper.text()).toContain('There was a problem sending the login link. Please try again.');
    expect(loggerErrors).toHaveLength(1);
  });

  it('records an unknown password reset address as a user mistake', async () => {
    const unknownAccount = new Error('Firebase: Error (auth/user-not-found).');
    unknownAccount.code = 'auth/user-not-found';
    wrapper = mountLogin();
    authRefs.roarfirekit.value = {
      sendPasswordResetEmail: () => Promise.reject(unknownAccount),
    };
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('missing@mail.com');
    await clickModalButton('Reset Password');
    await flushPromises();
    expect(captured.confirmRequests).toHaveLength(0);
    expect(wrapper.text()).toContain('There was a problem sending the password reset email. Please try again.');
    expect(loggerErrors).toHaveLength(0);
    expect(loggerUserMistakes).toEqual([
      [
        'trouble_login_unknown_account',
        {
          action: 'sendResetPasswordEmail',
          component: 'Login',
          authCode: 'auth/user-not-found',
        },
      ],
    ]);
  });

  it('shows a fallback message and reports to Sentry when the reset email request fails unexpectedly', async () => {
    wrapper = mountLogin();
    authRefs.roarfirekit.value = {
      sendPasswordResetEmail: () => Promise.reject(new Error('network down')),
    };
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('valid@mail.com');
    await clickModalButton('Reset Password');
    await flushPromises();
    expect(captured.confirmRequests).toHaveLength(0);
    expect(wrapper.text()).toContain('There was a problem sending the password reset email. Please try again.');
    expect(loggerErrors).toHaveLength(1);
  });

  it('uses Google popup on desktop when Stanford DCC Login is clicked', async () => {
    wrapper = mountLogin();
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('pageSignIn.researcherLoginBtn'))
      .trigger('click');
    await nextTick();
    mobileState.isMobile = false;
    await wrapper
      .find('.login-card')
      .findAll('span')
      .find((s) => s.text().includes('Stanford DCC Login'))
      .trigger('click');
    await flushPromises();
    expect(captured.googlePopupCalls).toBe(1);
    expect(captured.googleRedirectCalls).toBe(0);
  });

  it('uses Google redirect on mobile when Stanford DCC Login is clicked', async () => {
    wrapper = mountLogin();
    await wrapper
      .findAllComponents(PvButtonStub)
      .find((b) => b.text().includes('pageSignIn.researcherLoginBtn'))
      .trigger('click');
    await nextTick();
    mobileState.isMobile = true;
    await wrapper
      .find('.login-card')
      .findAll('span')
      .find((s) => s.text().includes('Stanford DCC Login'))
      .trigger('click');
    await flushPromises();
    expect(captured.googleRedirectCalls).toBe(1);
    expect(captured.googlePopupCalls).toBe(0);
  });

  it('shows "user not found" when a Google account has no Levante user document', async () => {
    // An unregistered Google account authenticates but has no `users` doc, so the fetch 404s.
    utilsMocks.fetchDocById.mockRejectedValueOnce({ response: { status: 404 } });
    wrapper = mountLogin();
    await switchToResearcherMode();
    mobileState.isMobile = false;
    await wrapper
      .find('.login-card')
      .findAll('span')
      .find((s) => s.text().includes('Stanford DCC Login'))
      .trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(
      'No account exists for this login. Contact your administrator if you need access.',
    );
    // Must not redirect into the app.
    expect(captured.routerReplaces).not.toContainEqual({ path: '/' });
  });

  it('redirects home for a registered Google user (even on legacy permissions)', async () => {
    authState.userId = 'uid-1';
    utilsMocks.fetchDocById.mockResolvedValueOnce({ id: 'uid-1', roles: [] });
    utilsMocks.getIdTokenClaims.mockResolvedValueOnce({ super_admin: false, useNewPermissions: false });
    wrapper = mountLogin();
    await switchToResearcherMode();
    mobileState.isMobile = false;
    await wrapper
      .find('.login-card')
      .findAll('span')
      .find((s) => s.text().includes('Stanford DCC Login'))
      .trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('No account exists for this login.');
    expect(captured.routerReplaces).toContainEqual({ path: '/' });
  });

  it('opens the trouble logging in modal and sends reset email for valid email', async () => {
    wrapper = mountLogin();
    await switchToResearcherMode();
    await openTroubleLoginModal();
    expect(wrapper.find('.roar-modal-stub').exists()).toBe(true);
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('valid@mail.com');
    await clickModalButton('Reset Password');
    await flushPromises();
    expect(captured.resetPasswordEmails).toEqual(['valid@mail.com']);
  });

  it('does not send reset email when forgot-password email is invalid', async () => {
    wrapper = mountLogin();
    await switchToResearcherMode();
    await openTroubleLoginModal();
    await wrapper.find('.roar-modal-stub').findAll('input')[0].setValue('not-an-email');
    await clickModalButton('Reset Password');
    await flushPromises();
    expect(captured.resetPasswordEmails).toHaveLength(0);
  });

  it('shows spinner overlay when spinner ref is true', async () => {
    wrapper = mountLogin();
    authRefs.spinner.value = true;
    await nextTick();
    expect(wrapper.find('.spinner-wrapper').exists()).toBe(true);
    expect(wrapper.find('.app-spinner-stub').exists()).toBe(true);
  });

  it('shows a session expired toast and strips the flag when sessionExpired is in the query', () => {
    routeState.query = { sessionExpired: 'true', mode: 'researcher' };
    wrapper = mountLogin();
    expect(captured.toasts).toHaveLength(1);
    expect(captured.toasts[0]).toMatchObject({ severity: 'warn', summary: 'Session expired' });
    expect(captured.routerReplaces).toEqual([{ query: { mode: 'researcher' } }]);
  });

  it('does not show a session expired toast without the query flag', () => {
    wrapper = mountLogin();
    expect(captured.toasts).toHaveLength(0);
    expect(captured.routerReplaces).toHaveLength(0);
  });

  it('ignores a non-keyboard event when checking caps lock', () => {
    wrapper = mountLogin();
    const input = wrapper.get('[data-cy="input-password"]').element;
    expect(() => input.dispatchEvent(new Event('keydown', { bubbles: true }))).not.toThrow();
    expect(wrapper.text()).not.toContain('capsLockIsOn');
  });

  it('shows the caps lock warning for a keyboard event', async () => {
    wrapper = mountLogin();
    const input = wrapper.get('[data-cy="input-password"]').element;
    const event = new KeyboardEvent('keydown', { bubbles: true });
    Object.defineProperty(event, 'getModifierState', { value: () => true });
    input.dispatchEvent(event);
    await nextTick();
    expect(wrapper.text()).toContain('capsLockIsOn');
  });
});
