import * as Sentry from '@sentry/vue';
import type { App } from 'vue';
import { isLevante } from '@/constants';
import {
  identitySiteName,
  omitSensitiveSentryFields,
  sentryUserFromUsername,
  usernameFromIdentity,
} from '@/helpers/sentryPrivacy';
import { LEVANTE_SENTRY_PROJECT_FLAG, resolveLevanteSentryDsn } from '@/sentryConfig';
import { useAuthStore } from '@/store/auth';
import { formattedLocale, languageOptions } from './translations/i18n';

const language = formattedLocale;

type SentryEventLike = {
  message?: string;
  logentry?: { message?: string };
  exception?: { values?: Array<{ type?: string; value?: string }> };
};

function eventTextHaystacks(event: SentryEventLike): string[] {
  return [
    event.message,
    event.logentry?.message,
    ...(event.exception?.values ?? []).flatMap((exception) => [exception.type, exception.value]),
  ].filter((value): value is string => typeof value === 'string');
}

function isCrossOriginVueRefSecurityError(event: SentryEventLike): boolean {
  return eventTextHaystacks(event).some((text) => text.includes('__v_isRef') && text.includes('cross-origin frame'));
}

function readSentryProjectFlag(): string | null {
  try {
    return window.localStorage.getItem(LEVANTE_SENTRY_PROJECT_FLAG);
  } catch {
    return null;
  }
}

export function initSentry(app: App) {
  // skip if levante instance
  let dsn: string;
  let regex: RegExp;
  let tracePropagationTargets: (string | RegExp)[];
  if (isLevante) {
    dsn = resolveLevanteSentryDsn(readSentryProjectFlag());
    regex = /https:\/\/hs-levante-admin-dev(--pr\d+-\w+)?\.web\.app/;
    tracePropagationTargets = [
      'https://hs-levante-admin-prod.web.app/**/*',
      'https://hs-levante-admin-dev.web.app/**/*',
      regex,
    ];
  } else {
    dsn = 'https://f15e3ff866394e93e00514b42113d03d@o4505913837420544.ingest.us.sentry.io/4506820782129152';
    regex = /https:\/\/roar-staging(--pr\d+-\w+)?\.web\.app/;
    tracePropagationTargets = ['localhost:5173', 'https://roar.education/**/*', regex];
  }

  const authStore = useAuthStore();

  Sentry.init({
    app,
    dsn,
    environment:
      (import.meta.env.VITE_FIREBASE_PROJECT ?? 'PROD').toUpperCase() === 'DEV' ? 'development' : 'production',
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.feedbackIntegration({
        showBranding: false,
        showName: false,
        showEmail: false,
        colorScheme: 'light',
        formTitle: languageOptions[language]?.translations?.sentryForm?.formTitle || 'Report a bug',
        buttonLabel: languageOptions[language]?.translations?.sentryForm?.buttonLabel || 'Submit',
        cancelButtonLabel: languageOptions[language]?.translations?.sentryForm?.cancelButtonLabel || 'Cancel',
        submitButtonLabel: languageOptions[language]?.translations?.sentryForm?.submitButtonLabel || 'Submit',
        namePlaceholder: languageOptions[language]?.translations?.sentryForm?.namePlaceholder || 'Name',
        emailPlaceholder: languageOptions[language]?.translations?.sentryForm?.emailPlaceholder || 'Email',
        messageLabel: languageOptions[language]?.translations?.sentryForm?.messageLabel || 'Message',
        messagePlaceholder: languageOptions[language]?.translations?.sentryForm?.messagePlaceholder || 'Message',
      }),
      Sentry.contextLinesIntegration(),
      Sentry.extraErrorDataIntegration(),
    ],
    attachStacktrace: true,
    sendDefaultPii: false,
    // Performance Monitoring
    tracesSampleRate: 0.2, // Capture 20% of the transactions
    tracePropagationTargets,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    ignoreErrors: [
      /Failed to read a named property '__v_isRef' from 'Window'/,
      // Safari rejects AudioContext.resume() while clips preload, before any tap;
      // jsPsych drops that promise, so it only ever surfaces as unhandled-rejection
      // noise. A resume that fails on Continue is reported separately as "Audio
      // context did not start", so ignoring this message does not hide real
      // failures. Matches a WebKit string.
      /Failed to start the audio device/i,
    ],
    beforeSend(event) {
      if (isCrossOriginVueRefSecurityError(event)) {
        return null;
      }

      if (event.user) {
        const username = usernameFromIdentity({
          username: event.user.username,
          email: event.user.email,
          siteName: identitySiteName(authStore.sites),
        });
        event.user = username ? sentryUserFromUsername(username) : {};
      }

      if (event.contexts?.geo) {
        delete event.contexts.geo;
      }

      if (event.extra) {
        event.extra = omitSensitiveSentryFields(event.extra);
      }

      if (event.contexts) {
        event.contexts = omitSensitiveSentryFields(event.contexts);
      }

      // Drop benign Firestore permission-denied errors raised while unauthenticated
      // (auth-transition / logout race). Genuine denials for logged-in users are kept.
      const isPermissionDenied = (event.exception?.values ?? []).some(
        (value) => typeof value.value === 'string' && /Missing or insufficient permissions/i.test(value.value),
      );
      if (isPermissionDenied && !authStore.isAuthenticated()) {
        return null;
      }

      return event;
    },
    beforeSendLog(log) {
      if (log.attributes) {
        log.attributes = omitSensitiveSentryFields(log.attributes);
      }
      return log;
    },
  });

  Sentry.setTag('commitSHA', import.meta.env.VITE_APP_VERSION);
  if (isLevante) Sentry.setTag('app', 'dashboard');

  // Set the user's language as a tag
  Sentry.setTag('user.language', language);
  // Set user information if authenticated
  if (authStore.isAuthenticated() && authStore.userData) {
    const username = usernameFromIdentity({
      username: typeof authStore.userData.username === 'string' ? authStore.userData.username : undefined,
      email: typeof authStore.userData.email === 'string' ? authStore.userData.email : undefined,
      siteName: identitySiteName(authStore.sites),
    });
    if (username) Sentry.setUser(sentryUserFromUsername(username));
  }
}
