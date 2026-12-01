import type { Driver, DriveStep } from 'driver.js';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerWizardNextClick, runWizard } from './index';

type OnNextClick = NonNullable<NonNullable<DriveStep['popover']>['onNextClick']>;
type NextOpts = Parameters<OnNextClick>[2];

const createGroupSelector = '[data-wizard="create-group"]';
const accordionSelector = '[data-wizard="requirements-accordion"][aria-expanded="false"]';
const requirementsTable = '[data-wizard="requirements-table"]';
const taskLanguageSelector = '[data-wizard="task-language"]';
const englishOption = 'English (North America)';

const previousStep: DriveStep = { element: '[data-wizard="download-template"]', popover: { title: 'Download' } };

const cleanups: Array<() => void> = [];

function createDriver() {
  return {
    setConfig: vi.fn(),
    drive: vi.fn(),
    refresh: vi.fn(),
    moveNext: vi.fn(),
  };
}

type TestDriver = ReturnType<typeof createDriver>;

function registerNextClick(element: string, onNextClick: OnNextClick) {
  const unregister = registerWizardNextClick(element, onNextClick);
  cleanups.push(unregister);
  return unregister;
}

function run(driver: TestDriver, steps: Array<DriveStep>) {
  runWizard({ driver: driver as unknown as Driver, force: true, steps });
}

function configuredSteps(driver: TestDriver): Array<DriveStep> {
  const config = driver.setConfig.mock.calls[0]?.[0] as { steps?: Array<DriveStep> } | undefined;
  if (!config?.steps) throw new Error('runWizard did not configure steps');
  return config.steps;
}

function stepAt(driver: TestDriver, index: number): DriveStep {
  const step = configuredSteps(driver)[index];
  if (!step) throw new Error(`missing configured step ${index}`);
  return step;
}

function optsFor(driver: TestDriver) {
  return { driver } as unknown as NextOpts;
}

// Runs the wizard with `first` followed by `next`, then presses Next on `first`.
function pressNext(driver: TestDriver, next: DriveStep, first: DriveStep = previousStep): Promise<unknown> {
  run(driver, [first, next]);
  const current = stepAt(driver, 0);
  const onNextClick = current.popover?.onNextClick;
  if (!onNextClick) throw new Error('expected an onNextClick on the first step');
  return Promise.resolve(onNextClick(undefined, current, optsFor(driver)));
}

function collapsedAccordionHeader(): HTMLButtonElement {
  const header = document.createElement('button');
  header.setAttribute('data-wizard', 'requirements-accordion');
  header.setAttribute('aria-expanded', 'false');
  document.body.appendChild(header);
  return header;
}

function taskLanguageDropdown(): { dropdown: HTMLElement; option: HTMLElement } {
  const dropdown = document.createElement('div');
  dropdown.setAttribute('data-wizard', 'task-language');
  const option = document.createElement('div');
  option.className = 'p-select-option';
  option.textContent = `  ${englishOption}  `;
  document.body.append(dropdown, option);
  return { dropdown, option };
}

describe('wizard steps', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    document.body.replaceChildren();
    vi.stubEnv('VITE_FIREBASE_PROJECT', 'DEV');
  });

  afterEach(() => {
    for (const cleanup of cleanups) cleanup();
    cleanups.length = 0;
    document.body.replaceChildren();
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe('clickBefore on Next', () => {
    it('clicks the selector when Next is pressed and advances 400ms later', async () => {
      vi.useFakeTimers();
      const header = collapsedAccordionHeader();
      const click = vi.spyOn(header, 'click');
      const driver = createDriver();

      const done = pressNext(driver, { element: requirementsTable, data: { clickBefore: accordionSelector } });

      expect(click).toHaveBeenCalledOnce();
      expect(driver.moveNext).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(399);
      expect(driver.moveNext).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await done;
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('advances immediately when the target is missing', async () => {
      const driver = createDriver();

      await pressNext(driver, { element: requirementsTable, data: { clickBefore: accordionSelector } });

      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('does not click a header that is already expanded', async () => {
      const header = collapsedAccordionHeader();
      header.setAttribute('aria-expanded', 'true');
      const click = vi.spyOn(header, 'click');
      const driver = createDriver();

      await pressNext(driver, { element: requirementsTable, data: { clickBefore: accordionSelector } });

      expect(click).not.toHaveBeenCalled();
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('does not click when the selector matches a non-HTML element', async () => {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('data-wizard', 'requirements-accordion');
      svg.setAttribute('aria-expanded', 'false');
      document.body.appendChild(svg);
      const click = vi.fn();
      (svg as unknown as { click: () => void }).click = click;
      const driver = createDriver();

      await pressNext(driver, { element: requirementsTable, data: { clickBefore: accordionSelector } });

      expect(click).not.toHaveBeenCalled();
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('runs the first step own Next handler after the click instead of moveNext', async () => {
      vi.useFakeTimers();
      const header = collapsedAccordionHeader();
      const click = vi.spyOn(header, 'click');
      const own = vi.fn();
      const driver = createDriver();

      const done = pressNext(
        driver,
        { element: requirementsTable, data: { clickBefore: accordionSelector } },
        { element: previousStep.element, popover: { title: 'Download', onNextClick: own } },
      );
      await vi.advanceTimersByTimeAsync(400);
      await done;

      expect(click).toHaveBeenCalledOnce();
      expect(own).toHaveBeenCalledOnce();
      expect(driver.moveNext).not.toHaveBeenCalled();
    });

    it('leaves steps without a clickBefore selector unchanged', () => {
      const driver = createDriver();
      const step: DriveStep = { element: '[data-wizard="download-template"]', popover: { title: 'Download' } };

      run(driver, [step, { element: requirementsTable, data: { clickBefore: '' } }]);

      expect(configuredSteps(driver)[0]).toEqual(step);
    });

    it('ignores a non-string clickBefore value', () => {
      const driver = createDriver();

      run(driver, [previousStep, { element: requirementsTable, data: { clickBefore: 1 } }]);

      expect(stepAt(driver, 0)).toEqual(previousStep);
    });
  });

  describe('selectOption on Next', () => {
    const selectOptionData = { selectOption: { open: taskLanguageSelector, text: englishOption } };
    const selectedTasks: DriveStep = { element: '[data-wizard="selected-tasks"]', data: selectOptionData };

    it('opens the dropdown, picks the matching option, then advances', async () => {
      vi.useFakeTimers();
      const { dropdown, option } = taskLanguageDropdown();
      const openClick = vi.spyOn(dropdown, 'click');
      const optionClick = vi.spyOn(option, 'click');
      const driver = createDriver();

      const done = pressNext(driver, selectedTasks);

      expect(openClick).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(299);
      expect(optionClick).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(optionClick).toHaveBeenCalledOnce();
      expect(driver.moveNext).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      await done;

      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('advances immediately when the dropdown is missing', async () => {
      const driver = createDriver();

      await pressNext(driver, selectedTasks);

      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('still advances when the option is missing', async () => {
      vi.useFakeTimers();
      const { dropdown, option } = taskLanguageDropdown();
      option.textContent = 'Spanish';
      const openClick = vi.spyOn(dropdown, 'click');
      const optionClick = vi.spyOn(option, 'click');
      const driver = createDriver();

      const done = pressNext(driver, selectedTasks);
      await vi.advanceTimersByTimeAsync(300);
      await done;

      expect(openClick).toHaveBeenCalledOnce();
      expect(optionClick).not.toHaveBeenCalled();
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('calls the first step registered Next handler after picking the option', async () => {
      vi.useFakeTimers();
      taskLanguageDropdown();
      const registered = vi.fn();
      registerNextClick(createGroupSelector, registered);
      const driver = createDriver();

      const done = pressNext(driver, selectedTasks, { element: createGroupSelector, popover: { title: 'Create' } });
      await vi.advanceTimersByTimeAsync(600);
      await done;

      expect(registered).toHaveBeenCalledOnce();
      expect(driver.moveNext).not.toHaveBeenCalled();
    });
  });

  describe('skipMissingElement', () => {
    it('is left to each step instead of being set for the whole tour', () => {
      const driver = createDriver();

      run(driver, [{ element: '[data-wizard="group-users"]', popover: { title: 'View users' } }]);

      const config = driver.setConfig.mock.calls[0]?.[0] as { skipMissingElement?: boolean };
      expect(config.skipMissingElement).toBeUndefined();
    });
  });

  describe('dynamic components', () => {
    it('attaches a registered next click to the matching step', () => {
      const onNextClick: OnNextClick = vi.fn();
      registerNextClick(createGroupSelector, onNextClick);
      const driver = createDriver();

      run(driver, [
        {
          element: createGroupSelector,
          popover: { title: 'Create a group', showButtons: ['previous', 'close'] },
        },
        { element: '[data-wizard="group-type"]', popover: { title: 'Choose a group type' } },
      ]);
      const steps = configuredSteps(driver);

      expect(steps[0]?.popover?.onNextClick).toBe(onNextClick);
      expect(steps[0]?.popover?.title).toBe('Create a group');
      expect(steps[0]?.popover?.showButtons).toEqual(['previous', 'close']);
      expect(steps[1]?.popover?.onNextClick).toBeUndefined();
      expect(driver.drive).toHaveBeenCalledOnce();
    });

    it('does not attach a callback when the step element is not a selector string', () => {
      const onNextClick: OnNextClick = vi.fn();
      registerNextClick(createGroupSelector, onNextClick);
      const driver = createDriver();
      const element = document.createElement('button');

      run(driver, [{ element }]);

      expect(configuredSteps(driver)[0]?.popover?.onNextClick).toBeUndefined();
    });

    it('drops the callback after it is unregistered', () => {
      const onNextClick: OnNextClick = vi.fn();
      const unregister = registerNextClick(createGroupSelector, onNextClick);
      unregister();
      const driver = createDriver();

      run(driver, [{ element: createGroupSelector, popover: { title: 'Create a group' } }]);

      expect(configuredSteps(driver)[0]?.popover?.onNextClick).toBeUndefined();
    });

    it('keeps a newer callback when an older registration is cleaned up', () => {
      const first: OnNextClick = vi.fn();
      const second: OnNextClick = vi.fn();
      const unregisterFirst = registerNextClick(createGroupSelector, first);
      registerNextClick(createGroupSelector, second);
      unregisterFirst();
      const driver = createDriver();

      run(driver, [{ element: createGroupSelector }]);

      expect(configuredSteps(driver)[0]?.popover?.onNextClick).toBe(second);
    });

    it('clicks the accordion on Next, then opens the dialog through the registered handler', async () => {
      vi.useFakeTimers();
      const modalTarget = document.createElement('div');
      modalTarget.setAttribute('data-wizard', 'group-type');
      const onNextClick: OnNextClick = (_element, _step, opts) => {
        document.body.appendChild(modalTarget);
        opts.driver.moveNext();
      };
      registerNextClick(createGroupSelector, onNextClick);
      const header = collapsedAccordionHeader();
      const click = vi.spyOn(header, 'click');
      const driver = createDriver();

      const done = pressNext(
        driver,
        { element: '[data-wizard="group-type"]', data: { clickBefore: accordionSelector } },
        { element: createGroupSelector, popover: { title: 'Create a group' } },
      );
      await vi.advanceTimersByTimeAsync(400);
      await done;

      expect(click).toHaveBeenCalledOnce();
      expect(document.querySelector('[data-wizard="group-type"]')).toBe(modalTarget);
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });
  });
});
