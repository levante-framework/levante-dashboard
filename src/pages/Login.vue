<template>
  <div v-if="spinner" class="spinner-wrapper">
    <AppSpinner />
  </div>

  <div v-if="isParticipantMode" class="language-selector-wrapper">
    <i aria-hidden="true" class="pi pi-language text-white"></i>
    <LanguageSelector />
  </div>

  <div :class="`login login--${mode}`">
    <div class="login-card">
      <div class="logo-wrapper">
        <img src="/LEVANTE/Levante_Logo.png" alt="Levante" class="logo" />
        <div :class="`login-mode login-mode--${mode}`">
          {{ mode === MODES.participant ? $t('participant') : 'Researcher' }}
        </div>
      </div>

      <div v-if="isParticipantMode" class="m-0 mt-4 font-semibold text-xl text-color text-center">{{ $t('pageSignIn.login') }}</div>

      <div v-else class="m-0 mt-4 font-semibold text-xl text-color text-center">Log in to access your dashboard</div>

      <PvMessage
        v-for="msg of messages"
        :key="msg?.id"
        :severity="msg?.severity"
        class="mt-4"
        closable
        icon="pi pi-times-circle"
      >
        {{ msg?.content }}
      </PvMessage>

      <form class="form" @submit.prevent="authWithEmailOrUsername">
        <div class="flex flex-column gap-1">
          <PvInputText
            :id="$t('authSignIn.emailId')"
            v-model="v$.email.$model"
            :placeholder="isParticipantMode ? $t('authSignIn.emailPlaceholder') : 'Username or email'"
            aria-describedby="email-error"
            class="w-full"
            data-cy="input-username-email"
            @blur="isCapsLockOn = false"
            @keydown="checkForCapsLock"
            @keyup="checkForCapsLock"
          />
          <div v-for="error in v$.email.$errors" :key="error.$uid" class="text-sm p-error font-medium">
            {{ error.$message }}
          </div>
        </div>

        <div class="flex flex-column gap-1">
          <PvPassword
            :id="$t('authSignIn.passwordId')"
            v-model="v$.password.$model"
            :feedback="false"
            :placeholder="isParticipantMode ? $t('authSignIn.passwordPlaceholder') : 'Password'"
            class="w-full"
            data-cy="input-password"
            hide-icon="pi pi-eye"
            show-icon="pi pi-eye-slash"
            toggle-mask
            @blur="isCapsLockOn = false"
            @keydown="checkForCapsLock"
            @keyup="checkForCapsLock"
          />
          <div v-for="error in v$.password.$errors" :key="error.$uid" class="text-sm p-error font-medium">
            {{ error.$message }}
          </div>
        </div>

        <div v-if="isCapsLockOn" class="text-center p-error font-medium">⇪ {{ $t('capsLockIsOn') }}</div>

        <small v-if="!isParticipantMode" class="ml-auto font-medium cursor-pointer select-none hover:underline" @click="isOpenTroubleLoginModal = true">Trouble logging in?</small>

        <PvButton
          v-if="isParticipantMode"
          :disabled="spinner"
          class="submit-btn"
          data-cy="submit-login-with-password"
          type="submit"
        >
          {{ $t('authSignIn.buttonLabel') + ' &rarr;' }}
        </PvButton>

        <PvButton v-else class="submit-btn" data-cy="submit-login-with-password" type="submit">Continue</PvButton>
      </form>

      <div v-if="!isParticipantMode && googleLoginError" class="font-medium text-sm p-error text-center mt-2">
        {{ googleLoginError }}
      </div>

      <div v-if="isParticipantMode" class="flex justify-content-center gap-1 mt-5">
        <div class="text-color-secondary text-center">{{ $t('pageSignIn.participantHelpMessage') }}</div>
      </div>

      <div v-else class="flex flex-column align-items-center">
        <div class="flex justify-content-between align-items-center w-full mt-3">
          <div class="flex gap-1 text-sm">
            <div class="text-color-secondary">Not sure how to log in?</div>
            <a
              href="https://researcher.levante-network.org/dashboard/administrator-log-in"
              target="_blank"
              class="font-medium text-color no-underline hover:underline"
            >
              Read login docs
            </a>
          </div>

          <a :href="freshdeskLink" target="_blank" class="help-link">
            <i class="pi pi-info-circle" /> Help
          </a>
        </div>

        <div class="divider">or</div>

        <span class="mt-2 text-sm text-color hover:underline cursor-pointer" @click="authWithGoogle">
          Stanford DCC Login
        </span>
      </div>
    </div>

    <div class="flex align-items-center gap-3 mt-5">
      <div v-if="isParticipantMode" class="uppercase font-medium text-xs text-white opacity-70">
        {{ $t('pageSignIn.areYouAResearcher') }}
      </div>

      <div v-else class="uppercase font-medium text-xs text-white opacity-70">Not a researcher?</div>

      <PvButton v-if="isParticipantMode" :class="`change-mode-btn change-mode-btn--${mode}`" @click="changeMode">
        {{ $t('pageSignIn.researcherLoginBtn') }}
      </PvButton>

      <PvButton v-else :class="`change-mode-btn change-mode-btn--${mode}`" @click="changeMode">
        Participant Login
      </PvButton>
    </div>
  </div>

  <RoarModal
    :draggable="false"
    :is-enabled="isOpenTroubleLoginModal"
    small
    style="max-width: 600px;"
    subtitle=""
    title="Trouble logging in?"
    @modal-closed="isOpenTroubleLoginModal = false"
  >
    <template #default>
      <div class="flex flex-column gap-3">
        <p class="m-0">Users should set a password for a more reliable login experience. Click <span class="font-semibold">Reset Password</span> to receive an email to reset your password. If you need a temporary solution, use a <span class="font-semibold">Login link</span>.</p>
        <small class="m-0 text-gray-500">Expect an email from <span class="font-semibold">{{ supportEmail }}</span>. Please add it to your approved senders list. You may also need to look for it in your junkmail folder.</small>
        <PvInputText v-model="v$.email.$model" placeholder="Username or email" class="w-full" />
      </div>
    </template>

    <template #footer>
      <PvButton
        :disabled="!isResetEmailValid"
        label="Login Link"
        severity="danger"
        tabindex="0"
        text
        @click="loginWithEmailLink"
      />

      <PvButton
        :disabled="!isResetEmailValid"
        label="Reset Password"
        tabindex="0"
        @click="sendResetPasswordEmail"
      />
    </template>
  </RoarModal>

  <PvConfirmDialog group="login" style="max-width: 600px;" />
</template>

<script setup lang="ts">
import useVuelidate from '@vuelidate/core';
import { helpers, required } from '@vuelidate/validators';
import { storeToRefs } from 'pinia';
import PvButton from 'primevue/button';
import PvConfirmDialog from 'primevue/confirmdialog';
import PvInputText from 'primevue/inputtext';
import PvMessage from 'primevue/message';
import PvPassword from 'primevue/password';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppSpinner from '@/components/AppSpinner.vue';
import LanguageSelector from '@/components/LanguageSelector.vue';
import RoarModal from '@/components/modals/RoarModal.vue';
import { APP_ROUTES } from '@/constants/routes';
import { TOAST_DEFAULT_LIFE_DURATION, TOAST_SEVERITIES } from '@/constants/toasts';
import { isEmailValid, isMobileBrowser } from '@/helpers';
import { sortAssignmentsByDateOpened } from '@/helpers/assignments';
import { getUserAssignments } from '@/helpers/query/assignments';
import { fetchDocById, getIdTokenClaims } from '@/helpers/query/utils';
import { logger } from '@/logger';
import { useAssignmentsStore } from '@/store/assignments';
import { type UserClaims, type UserData, useAuthStore } from '@/store/auth';

const MODES = {
  participant: 'participant',
  researcher: 'researcher',
} as const;

type Mode = (typeof MODES)[keyof typeof MODES];

type Message = {
  id: string;
  severity: string;
  content: string;
};

const assignmentsStore = useAssignmentsStore();
const authStore = useAuthStore();
const confirm = useConfirm();
const route = useRoute();
const router = useRouter();
const toast = useToast();

const { setUserAssignments } = assignmentsStore;
const { roarfirekit, routeToProfile, spinner, ssoProvider } = storeToRefs(authStore);
const {
  getUserId,
  initiateLoginWithEmailLink,
  isUserAdmin,
  isUserSuperAdmin,
  logInWithEmailAndPassword,
  setUserClaims,
  setUserData,
  loginWithGooglePopup,
  loginWithGoogleRedirect,
} = authStore;

function redirectAfterLogin() {
  if (!getUserId()) return;

  if (ssoProvider.value) {
    router.replace({ path: APP_ROUTES.SSO });
  } else if (routeToProfile.value) {
    router.replace({ path: APP_ROUTES.ACCOUNT_PROFILE });
  } else {
    router.replace({ path: APP_ROUTES.HOME });
  }
}

const freshdeskLink = 'https://levante-support.freshdesk.com/support/tickets/new';
const supportEmail = 'levantedcc@gmail.com';
const googleLoginError = ref('');
const isCapsLockOn = ref(false);
const isOpenTroubleLoginModal = ref(false);
const isOpenWarningModal = ref(false);
const messages = ref<Array<Message>>([]);
const mode = ref<Mode>(MODES.participant);

const isParticipantMode = computed(() => mode.value === MODES.participant);

const formState = reactive({
  email: '',
  password: '',
});

const formRules = {
  email: { required: helpers.withMessage('Username/email is required', required) },
  password: {
    required: helpers.withMessage('Password is required', required),
  },
};

const v$ = useVuelidate(formRules, formState);

const isResetEmailValid = computed(() => isEmailValid(formState.email));

const authWithEmailOrUsername = async () => {
  spinner.value = true;
  googleLoginError.value = '';
  messages.value = [];

  const isValid = await v$.value.$validate();
  if (!isValid) {
    spinner.value = false;
    return;
  }

  let { email, password } = formState;

  if (!email.includes('@')) {
    email = `${email}@levante.com`;
  }

  logInWithEmailAndPassword({ email, password })
    .then(async () => {
      await getAuthUserClaims();
      await getAuthUserData();

      if (!isUserAdmin() && !isUserSuperAdmin()) {
        await getAuthUserAssignments();
      }

      redirectAfterLogin();
    })
    .catch((e) => {
      const errorCodes = [
        'auth/invalid-email',
        'auth/user-not-found',
        'auth/wrong-password',
        'auth/invalid-credential',
      ];
      if (errorCodes.includes(e.code)) {
        messages.value.push({
          id: e.code,
          severity: 'error',
          content: 'Incorrect username/email or password',
        });
        logger.userMistake('login_incorrect_credentials', {
          component: 'Login',
          authCode: e.code,
        });
        return;
      }
      throw e;
    })
    .finally(() => {
      spinner.value = false;
    });
};

const authWithGoogle = async () => {
  if (isMobileBrowser()) return loginWithGoogleRedirect();

  spinner.value = true;
  googleLoginError.value = '';
  messages.value = [];

  loginWithGooglePopup()
    .then(async () => {
      // A Google account that was never registered as a Levante user authenticates
      // successfully but has no corresponding `users` document, so the fetch 404s.
      let userData: UserData;
      try {
        userData = (await fetchDocById('users', getUserId()!)) as UserData;
      } catch (error) {
        if ((error as { response?: { status?: number } })?.response?.status === 404) {
          googleLoginError.value = 'No account exists for this login. Contact your administrator if you need access.';
          return;
        }
        throw error;
      }

      await getAuthUserClaims();
      setUserData(userData);

      if (!isUserAdmin() && !isUserSuperAdmin()) {
        await getAuthUserAssignments();
      }

      redirectAfterLogin();
    })
    .catch((e) => {
      console.log('ERROR', e);
      const errorCode = e?.code;

      if (errorCode === 'auth/email-already-in-use') {
        isOpenWarningModal.value = true;
        spinner.value = false;
        return;
      }

      googleLoginError.value = 'Login failed. Something went wrong. Please contact your administrator.';
      console.error('Google login error', e);
    })
    .finally(() => {
      spinner.value = false;
    });
};

const getAuthUserAssignments = async () => {
  try {
    const userAssignments = await getUserAssignments(getUserId());
    const sortedAssignments = sortAssignmentsByDateOpened(userAssignments);
    setUserAssignments(sortedAssignments);
  } catch (error) {
    logger.error(new Error('Failed to get user assignments', { cause: error }), {
      tags: { component: 'Login', function: 'getAuthUserAssignments' },
    });
  }
};

const getAuthUserClaims = async () => {
  try {
    const userClaims = await getIdTokenClaims();
    setUserClaims(userClaims as UserClaims);
  } catch (error) {
    logger.error(new Error('Failed to get user claims', { cause: error }), {
      tags: { component: 'Login', function: 'getAuthUserClaims' },
    });
  }
};

const getAuthUserData = async () => {
  try {
    const userData = await fetchDocById('users', getUserId()!);
    setUserData(userData as UserData);
  } catch (error) {
    logger.error(new Error('Failed to get user data', { cause: error }), {
      tags: { component: 'Login', function: 'getAuthUserData' },
    });
  }
};

const changeMode = async (): Promise<void> => {
  v$.value.$reset();
  mode.value = isParticipantMode.value ? MODES.researcher : MODES.participant;
};

const checkForCapsLock = (e: Event): void => {
  if (e instanceof KeyboardEvent) {
    isCapsLockOn.value = e.getModifierState('CapsLock');
  }
};

const closeTroubleLoginModal = () => {
  isOpenTroubleLoginModal.value = false;
};

const handleTroubleModalError = (e: unknown, fallbackCode: string, fallbackMessage: string) => {
  closeTroubleLoginModal();

  const code = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : fallbackCode;
  const isEmailNotRegistered = code === 'levante/email-not-registered';
  const isUnknownAccount = isEmailNotRegistered || code === 'auth/user-not-found';

  messages.value = [
    {
      id: code,
      severity: 'error',
      content: e instanceof Error && isEmailNotRegistered ? e.message : fallbackMessage,
    },
  ];

  if (isUnknownAccount) {
    logger.userMistake('trouble_login_unknown_account', {
      action: fallbackCode,
      component: 'Login',
      authCode: code,
    });
    return;
  }

  logger.error(new Error('Trouble-logging-in modal action failed', { cause: e }), {
    tags: { action: fallbackCode, component: 'Login' },
  });
};

const sendResetPasswordEmail = () => {
  const { email } = formState;
  if (!isEmailValid(email)) return false;

  return roarfirekit
    .value!.sendPasswordResetEmail(email)
    .then(() => {
      closeTroubleLoginModal();
      confirmEmailSent(
        `An email to reset your password is on its way to you from ${supportEmail}. This could take 5-10 minutes. Check your spam folder if you can't find it. If it never arrives, open a ticket with us.`,
      );
    })
    .catch((e) => {
      handleTroubleModalError(
        e,
        'sendResetPasswordEmail',
        'There was a problem sending the password reset email. Please try again.',
      );
    });
};

const confirmEmailSent = (message: string) => {
  confirm.require({
    group: 'login',
    message,
    header: 'Email sent',
    acceptProps: {
      label: 'Continue',
    },
    rejectProps: {
      label: 'Open ticket',
      outlined: true,
      severity: 'danger',
    },
    reject: () => window.open(freshdeskLink, '_blank'),
  });
};

const loginWithEmailLink = () => {
  const { email } = formState;
  if (!isEmailValid(email)) return false;

  return initiateLoginWithEmailLink({ email })
    .then(() => {
      closeTroubleLoginModal();
      confirmEmailSent(
        `An email to log in with a link is on its way to you from ${supportEmail}. This could take 5-10 minutes. Check your spam folder if you can't find it. If it never arrives, open a ticket with us.`,
      );
    })
    .catch((e) => {
      handleTroubleModalError(e, 'loginWithEmailLink', 'There was a problem sending the login link. Please try again.');
    });
};

onMounted(() => {
  if (route.query.sessionExpired) {
    toast.add({
      severity: TOAST_SEVERITIES.WARN,
      summary: 'Session expired',
      detail: 'Your session expired. Please log in again.',
      life: TOAST_DEFAULT_LIFE_DURATION,
    });

    const { sessionExpired: _sessionExpired, ...query } = route.query;

    router.replace({ query });
  }
});
</script>

<style scoped lang="scss">
.spinner-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: auto;
  min-height: 100dvh;
  background-color: rgba(white, 0.7);
  backdrop-filter: blur(5px);
  position: fixed;
  top: 0;
  left: 0;
  z-index: 9999;
}

.language-selector-wrapper {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 1;
}

.login {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: auto;
  min-height: 100dvh;
  margin: 0;
  padding: 2rem 0;
  background-color: var(--primary-color);
  position: relative;
  isolation: isolate;
  overflow-y: auto;

  &::before {
    content: '';
    display: block;
    background-image: url('/levante-icon-black.svg');
    background-position: center;
    background-size: 150% auto;
    opacity: 0.04;
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
  }

  &.login--researcher {
    background-color: var(--secondary-color);
  }
}

.levante-icon-black {
  display: block;
  width: 150%;
  height: auto;
  opacity: 0.05;
  position: fixed;
  right: 25%;
  user-select: none;
  pointer-events: none;
}

.login-card {
  display: block;
  width: 100%;
  max-width: 500px;
  height: auto;
  margin: 0;
  padding: 40px 32px;
  background-color: white;
  border-radius: 8px;
  position: relative;
  box-shadow:
    rgba(0, 0, 0, 0.07) 0px 1px 2px,
    rgba(0, 0, 0, 0.07) 0px 2px 4px,
    rgba(0, 0, 0, 0.07) 0px 4px 8px,
    rgba(0, 0, 0, 0.07) 0px 8px 16px,
    rgba(0, 0, 0, 0.07) 0px 16px 32px,
    rgba(0, 0, 0, 0.07) 0px 32px 64px;
}

.logo-wrapper {
  display: block;
  width: 100%;
  max-width: 200px;
  height: auto;
  margin: 0 auto;
  padding: 0;
  position: relative;
}

.logo {
  display: block;
  width: 100%;
  height: auto;
  margin: 0;
  padding: 0;
}

.login-mode {
  display: inline-block;
  margin: 0;
  padding: 3px 5px;
  background-color: rgba(var(--bright-red-rgb), 0.1);
  border-radius: 4px;
  font-weight: 600;
  font-size: 10px;
  color: var(--primary-color);
  text-transform: uppercase;
  position: absolute;
  top: calc(100% - 14px);
  left: auto;
  right: 0;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 2rem 0 0;
}

.login-with-email-link,
.forgot-password-link {
  display: block;
  font-weight: 500;
  color: var(--text-color-secondary);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.submit-btn {
  width: 100%;
  height: auto;
  min-height: 50px;
  border-radius: 999px;
  font-weight: 600;
}

.divider {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  height: auto;
  margin: 1rem 0;
  font-weight: 500;
  font-size: 12px;
  color: var(--gray-400);
  text-transform: uppercase;
  position: relative;

  &::before,
  &::after {
    content: '';
    display: block;
    flex: 1;
    height: auto;
    border-bottom: 1px solid var(--gray-200);
  }

  &.divider--left {
    justify-content: flex-start;

    &::before {
      display: none;
    }
  }

  &.divider--right {
    justify-content: flex-end;

    &::after {
      display: none;
    }
  }
}

.google-login-btn {
  display: inline-flex;
  width: 100%;
  height: auto;
  min-height: 50px;
  margin: 0;
  font-weight: 600;
  border-radius: 999px;
  background-color: transparent;
  border: 1px solid var(--gray-200);
  color: var(--text-color);

  &:hover {
    background-color: white !important;
    border: 1px solid var(--primary-color) !important;
    color: var(--text-color) !important;
  }
}

.google-login-btn-logo {
  display: block;
  width: 1.5rem;
  height: auto;
  margin: 0;
}

.help-link {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 0.25rem;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: 6px;
  font-weight: 500;
  color: var(--text-color);
  text-decoration: none;
  transition: background-color 0.2s ease-out;

  &:hover {
    background-color: var(--gray-100);
  }
}

.change-mode-btn {
  display: inline-flex;
  margin: 0;
  padding: 0.5rem 1.5rem;
  font-weight: 600;
  border: 1px solid rgba(white, 1);
  border-radius: 999px;
  background-color: transparent;

  &:hover {
    background-color: white !important;
    border: 1px solid white !important;
    color: var(--primary-color) !important;
  }

  &.change-mode-btn--researcher {
    &:hover {
      color: var(--secondary-color) !important;
    }
  }
}
</style>
