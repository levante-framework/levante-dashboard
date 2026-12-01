import { type Config, type Driver, type DriveStep, driver as driverjs } from 'driver.js';
import { storeToRefs } from 'pinia';
import { LEVANTE_TRANSLATIONS } from '@/constants/bucket';
import { logger } from '@/logger';
import { useLevanteStore } from '@/store/levante';

interface RunWizardOptions {
  config?: Config;
  driver?: Driver;
  force?: boolean;
  steps?: Array<DriveStep>;
}

const localStorageKey = 'levanteTourDismissed';
const localStorageValue = 'true';
const remoteCache = new Map<string, Array<DriveStep>>();

type DriveStepPopover = NonNullable<DriveStep['popover']>;
type OnNextClick = NonNullable<DriveStepPopover['onNextClick']>;

// Remote wizard steps are plain JSON and can't carry callbacks. Components register an
// `onNextClick` for a given `data-wizard` selector here, keyed by that selector, so steps
// loaded from JSON can still trigger app behavior (e.g. opening a modal) before advancing.
const nextClickByElement = new Map<string, OnNextClick>();

export const registerWizardNextClick = (element: string, onNextClick: OnNextClick): (() => void) => {
  nextClickByElement.set(element, onNextClick);
  return () => {
    if (nextClickByElement.get(element) === onNextClick) nextClickByElement.delete(element);
  };
};

// `data.clickBefore` (a selector to click, e.g. a collapsed accordion header) and
// `data.selectOption` ({ open, text }, a dropdown and the option to pick) are declared on the step
// that needs them. They run on Next from the step before, then the Next action advances.
const clickBeforeWaitMs = 400;
const selectOptionWaitMs = 300;

// Delay after a registered next click opens a dialog, before advancing (used by ListGroups).
export const clickBeforeRefreshMs = 300;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const clickBeforeSelector = (step: DriveStep): string | undefined => {
  const selector = step.data?.clickBefore;
  return typeof selector === 'string' && selector.length > 0 ? selector : undefined;
};

const selectOptionFor = (step: DriveStep): { open: string; text: string } | undefined => {
  const { open, text } = step.data?.selectOption ?? {};
  return typeof open === 'string' && typeof text === 'string' ? { open, text } : undefined;
};

const runClickBefore = async (selector: string) => {
  const target = document.querySelector(selector);
  if (!(target instanceof HTMLElement)) return;
  target.click();
  await wait(clickBeforeWaitMs);
};

const runSelectOption = async ({ open, text }: { open: string; text: string }) => {
  const dropdown = document.querySelector(open);
  if (!(dropdown instanceof HTMLElement)) return;
  dropdown.click();
  await wait(selectOptionWaitMs);
  const option = Array.from(document.querySelectorAll<HTMLElement>('.p-select-option')).find(
    (el) => el.textContent?.trim() === text,
  );
  if (!option) return;
  option.click();
  await wait(selectOptionWaitMs);
};

// Each step's Next runs the actions declared on the following step, then the step's own handler
// (a registered one, or one set in code). With no handler, driver's default Next is used.
const withNextActions = (steps: Array<DriveStep>): Array<DriveStep> =>
  steps.map((step, index) => {
    const registered = typeof step.element === 'string' ? nextClickByElement.get(step.element) : undefined;
    const own = registered ?? step.popover?.onNextClick;
    const next = steps[index + 1];
    const selectOption = next ? selectOptionFor(next) : undefined;
    const clickBefore = next ? clickBeforeSelector(next) : undefined;

    const onNextClick: OnNextClick | undefined =
      selectOption || clickBefore
        ? async (element, current, opts) => {
            if (selectOption) await runSelectOption(selectOption);
            if (clickBefore) await runClickBefore(clickBefore);
            if (own) return own(element, current, opts);
            opts.driver.moveNext();
          }
        : registered;

    if (!onNextClick) return step;
    return { ...step, popover: { ...step.popover, onNextClick } };
  });

export const clearWizardSteps = () => {
  const levanteStore = useLevanteStore();
  const { setWizardSteps } = levanteStore;
  setWizardSteps([]);
};

export const dismissWizard = () => {
  localStorage.setItem(localStorageKey, localStorageValue);
};

export const fetchWizardSteps = async (wizard: string) => {
  if (!wizard.trim().length) return null;

  const levanteStore = useLevanteStore();
  const { setWizardSteps } = levanteStore;
  const filename = wizard.replace(/\.json$/, '');
  const cached = remoteCache.get(filename);
  if (cached) {
    setWizardSteps(cached);
    return cached;
  }

  const url = `${LEVANTE_TRANSLATIONS}/wizards/${filename}.json`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      clearWizardSteps();
      return null;
    }

    const data = await response.json();
    if (!data || typeof data !== 'object') {
      clearWizardSteps();
      return null;
    }

    setWizardSteps(data as Array<DriveStep>);
    remoteCache.set(filename, data as Array<DriveStep>);

    return data;
  } catch (error) {
    logger.capture('Failed to fetch wizard steps', { error });
    clearWizardSteps();
    return null;
  }
};

export const resolveWizardSteps = (...sources: Array<Array<DriveStep> | undefined>): Array<DriveStep> | undefined =>
  sources.find((source) => (source?.length ?? 0) > 0);

export const runWizard = ({ config = {}, driver = driverjs(), force = false, steps = [] }: RunWizardOptions = {}) => {
  if ((import.meta.env.VITE_FIREBASE_PROJECT ?? 'PROD').toUpperCase() !== 'DEV') return;

  const levanteStore = useLevanteStore();
  const { wizardSteps } = storeToRefs(levanteStore);
  const isDismissed = localStorage.getItem(localStorageKey);

  if (!force && isDismissed?.toLowerCase() === localStorageValue) return;

  const defaultConfig = {
    popoverClass: 'djs-levante-theme',
    onDestroyed: () => dismissWizard(),
    ...config,
  };

  const resolvedSteps = resolveWizardSteps(wizardSteps.value, steps, config.steps);
  if (!resolvedSteps) return;

  driver.setConfig({
    ...defaultConfig,
    steps: withNextActions(resolvedSteps),
  });

  driver.drive();
};
