import { ROLES } from '@levante-framework/permissions-core';
import { mount } from '@vue/test-utils';
import type { Driver, DriveStep } from 'driver.js';
import type { User } from 'firebase/auth';
import { createPinia, setActivePinia } from 'pinia';
import PrimeVue from 'primevue/config';
import PvSelect from 'primevue/select';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEVANTE_TRANSLATIONS } from '@/constants/bucket';
import { logger } from '@/logger';
import { useAuthStore } from '@/store/auth';
import { useLevanteStore } from '@/store/levante';
import { fetchWizardSteps, registerWizardBeforeStart, registerWizardNextClick, runWizard } from './index';

type OnNextClick = NonNullable<NonNullable<DriveStep['popover']>['onNextClick']>;
type NextOpts = Parameters<OnNextClick>[2];

const createGroupSelector = '[data-wizard="create-group"]';
const accordionSelector = '[data-wizard="requirements-accordion"][aria-expanded="false"]';
const requirementsTable = '[data-wizard="requirements-table"]';
const taskLanguageSelector = '[data-wizard="task-language"]';
const englishOption = 'English (North America)';

const previousStep: DriveStep = { element: '[data-wizard="download-template"]', popover: { title: 'Download' } };

type TestDriver = {
  setConfig: ReturnType<typeof vi.fn>;
  drive: ReturnType<typeof vi.fn>;
  refresh: ReturnType<typeof vi.fn>;
  moveNext: ReturnType<typeof vi.fn>;
};

const cleanups: Array<() => void> = [];
const drivers: Array<TestDriver> = [];

function createDriver(): TestDriver {
  const driver = {
    setConfig: vi.fn(),
    drive: vi.fn(),
    refresh: vi.fn(),
    moveNext: vi.fn(),
  };
  drivers.push(driver);
  return driver;
}

// Ends each tour the test started, so tasks the wizard remembers adding don't leak into the next test.
function endTours() {
  for (const driver of drivers.splice(0)) {
    const config = driver.setConfig.mock.calls[0]?.[0] as { onDestroyed?: () => void } | undefined;
    config?.onDestroyed?.();
  }
}

function registerNextClick(element: string, onNextClick: OnNextClick) {
  const unregister = registerWizardNextClick(element, onNextClick);
  cleanups.push(unregister);
  return unregister;
}

function signIn(uid: string) {
  useAuthStore().firebaseUser = { adminFirebaseUser: { uid } as User };
}

function grantRole(role: string) {
  const auth = useAuthStore();
  auth.shouldUsePermissions = true;
  auth.currentSite = 'site-1';
  auth.userData = { roles: [{ siteId: 'site-1', role, siteName: 'Site 1' }] };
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
  });

  afterEach(() => {
    endTours();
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
      const optionClick = vi.fn();
      option.addEventListener('mousedown', optionClick);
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
      const optionClick = vi.fn();
      option.addEventListener('mousedown', optionClick);
      const driver = createDriver();

      const done = pressNext(driver, selectedTasks);
      await vi.advanceTimersByTimeAsync(300);
      await done;

      expect(openClick).toHaveBeenCalledOnce();
      expect(optionClick).not.toHaveBeenCalled();
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('selects the option in a real PrimeVue Select', async () => {
      const wrapper = mount(PvSelect, {
        attachTo: document.body,
        global: { plugins: [PrimeVue] },
        props: {
          modelValue: null,
          options: [
            { name: englishOption, value: 'en-US' },
            { name: 'Spanish (Colombia)', value: 'es-CO' },
          ],
          optionLabel: 'name',
          optionValue: 'value',
          'data-wizard': 'task-language',
        },
      });
      const driver = createDriver();

      await pressNext(driver, selectedTasks);

      expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['en-US']);
      expect(driver.moveNext).toHaveBeenCalledOnce();
      wrapper.unmount();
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

  describe('addTasks and clearAddedTasks', () => {
    const addTasksStep: DriveStep = {
      element: '[data-wizard="selected-tasks"]',
      data: { addTasks: ['Instructions', 'Math'] },
      popover: { title: 'Add tasks' },
    };
    const reorderStep: DriveStep = {
      element: '[data-wizard="task-controls"]',
      data: { clearAddedTasks: true },
      popover: { title: 'Reorder and remove' },
    };
    const afterStep: DriveStep = {
      element: '[data-wizard="assignment-sequential-option"]',
      popover: { title: 'Next' },
    };

    // A picker with one "select" chevron per task, and a Selected Tasks panel that receives the cards.
    function taskPicker(names: Array<string>) {
      const picker = document.createElement('div');
      picker.setAttribute('data-wizard', 'task-picker');
      const selected = document.createElement('div');
      selected.setAttribute('data-wizard', 'selected-tasks');
      const addCard = (name: string) => {
        const card = document.createElement('div');
        card.className = 'variant-card';
        const label = document.createElement('span');
        label.className = 'font-bold';
        label.textContent = name;
        const remove = document.createElement('button');
        remove.className = 'variant-card-control--close';
        remove.addEventListener('click', () => card.remove());
        card.append(label, remove);
        selected.append(card);
      };
      for (const name of names) {
        const group = document.createElement('div');
        group.className = 'task-section-group';
        const title = document.createElement('div');
        title.className = 'task-section-task-name';
        title.textContent = ` ${name} `;
        const chevron = document.createElement('button');
        chevron.setAttribute('data-cy', 'selected-variant');
        chevron.addEventListener('click', () => addCard(name));
        group.append(title, chevron);
        picker.append(group);
      }
      picker.append(selected);
      document.body.append(picker);
      return {
        addCard,
        selectedNames: () => Array.from(selected.querySelectorAll('.font-bold')).map((el) => el.textContent),
      };
    }

    it('adds each named task on Next from the step before, then advances', async () => {
      vi.useFakeTimers();
      const { selectedNames } = taskPicker(['Instructions', 'Math', 'Memory']);
      const driver = createDriver();

      const done = pressNext(driver, addTasksStep);

      expect(selectedNames()).toEqual(['Instructions', 'Math']);
      expect(driver.moveNext).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      await done;
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('advances without waiting when a task is not in the picker', async () => {
      const { selectedNames } = taskPicker([]);
      const driver = createDriver();

      await pressNext(driver, addTasksStep);

      expect(selectedNames()).toEqual([]);
      expect(driver.moveNext).toHaveBeenCalledOnce();
    });

    it('removes the added tasks on Next from the step that declares clearAddedTasks', async () => {
      vi.useFakeTimers();
      const { selectedNames } = taskPicker(['Instructions', 'Math']);
      const driver = createDriver();
      const added = pressNext(driver, addTasksStep);
      await vi.advanceTimersByTimeAsync(300);
      await added;

      const reorderDriver = createDriver();
      run(reorderDriver, [previousStep, addTasksStep, reorderStep, afterStep]);
      const reorder = stepAt(reorderDriver, 2);
      const cleared = Promise.resolve(reorder.popover?.onNextClick?.(undefined, reorder, optsFor(reorderDriver)));

      expect(reorderDriver.moveNext).toHaveBeenCalledOnce();
      expect(selectedNames()).toEqual(['Instructions', 'Math']);
      await vi.advanceTimersByTimeAsync(0);
      expect(selectedNames()).toEqual([]);
      await vi.advanceTimersByTimeAsync(300);
      await cleared;
    });

    it('leaves tasks the user already selected, when adding and when clearing', async () => {
      vi.useFakeTimers();
      const { addCard, selectedNames } = taskPicker(['Instructions', 'Math']);
      addCard('Math');
      const driver = createDriver();
      const added = pressNext(driver, addTasksStep);
      await vi.advanceTimersByTimeAsync(300);
      await added;
      expect(selectedNames()).toEqual(['Math', 'Instructions']);

      const reorderDriver = createDriver();
      run(reorderDriver, [previousStep, addTasksStep, reorderStep, afterStep]);
      const reorder = stepAt(reorderDriver, 2);
      const cleared = Promise.resolve(reorder.popover?.onNextClick?.(undefined, reorder, optsFor(reorderDriver)));
      await vi.advanceTimersByTimeAsync(300);
      await cleared;

      expect(selectedNames()).toEqual(['Math']);
    });

    it('removes the added tasks when the tour ends', async () => {
      vi.useFakeTimers();
      signIn('user-a');
      const { selectedNames } = taskPicker(['Instructions', 'Math']);
      const driver = createDriver();
      const added = pressNext(driver, addTasksStep);
      await vi.advanceTimersByTimeAsync(300);
      await added;
      expect(selectedNames()).toEqual(['Instructions', 'Math']);

      const config = driver.setConfig.mock.calls[0]?.[0] as { onDestroyed: () => void };
      config.onDestroyed();

      expect(selectedNames()).toEqual([]);
      expect(localStorage.getItem('levanteTourDismissed:user-a')).toBe('true');
    });
  });

  describe('keeps the highlight above the footer', () => {
    function footerAndTarget(targetTop: number, targetBottom: number) {
      const footer = document.createElement('footer');
      footer.className = 'footer';
      footer.getBoundingClientRect = () => ({ height: 56 }) as DOMRect;
      const target = document.createElement('button');
      document.body.append(footer, target);
      target.getBoundingClientRect = () => ({ top: targetTop, bottom: targetBottom }) as DOMRect;
      return target;
    }

    function onHighlighted(driver: TestDriver, element: Element) {
      const config = driver.setConfig.mock.calls[0]?.[0] as { onHighlighted: (el: Element) => void };
      config.onHighlighted(element);
    }

    beforeEach(() => {
      vi.stubGlobal('innerHeight', 800);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('scrolls up when the target sits under the footer', () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const target = footerAndTarget(700, 790);
      const driver = createDriver();
      run(driver, [previousStep]);

      onHighlighted(driver, target);

      // Visible bottom is 800 - 56 = 744; overlap 46, plus 16px clearance.
      expect(scrollBy).toHaveBeenCalledWith({ top: 62 });
    });

    it('does not scroll when the target is already clear of the footer', () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const target = footerAndTarget(300, 400);
      const driver = createDriver();
      run(driver, [previousStep]);

      onHighlighted(driver, target);

      expect(scrollBy).not.toHaveBeenCalled();
    });

    it('never scrolls the top of the target off screen', () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
      const target = footerAndTarget(40, 790);
      const driver = createDriver();
      run(driver, [previousStep]);

      onHighlighted(driver, target);

      // Only 24px of room above the target (40 - 16), which is less than the 62px overlap clearance.
      expect(scrollBy).toHaveBeenCalledWith({ top: 24 });
    });
  });

  describe('keeps the popover beside its target', () => {
    function popoverAndTarget() {
      const popover = document.createElement('div');
      popover.className = 'driver-popover';
      popover.style.top = '0px';
      popover.style.right = '0px';
      popover.getBoundingClientRect = () =>
        ({ width: 280, height: 140, top: 0, right: 280, bottom: 140, left: 0 }) as DOMRect;
      const target = document.createElement('button');
      let rect = { top: 120, bottom: 160, left: 640, right: 800, width: 160, height: 40 };
      target.getBoundingClientRect = () => rect as DOMRect;
      document.body.append(popover, target);
      return {
        popover,
        target,
        place(next: typeof rect) {
          rect = next;
        },
      };
    }

    function highlighted(driver: TestDriver, element: Element, side: 'top' | 'bottom' = 'bottom') {
      const config = driver.setConfig.mock.calls[0]?.[0] as {
        onHighlighted: (el: Element, step: DriveStep) => void;
      };
      config.onHighlighted(element, { popover: { side, align: 'start' } });
    }

    beforeEach(() => {
      vi.stubGlobal('innerHeight', 800);
      vi.stubGlobal('innerWidth', 1280);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('leaves the popover where the tour placed it while the target is on screen', () => {
      const { popover, target } = popoverAndTarget();
      const driver = createDriver();
      run(driver, [previousStep]);

      highlighted(driver, target);

      expect(popover.style.top).toBe('0px');
      expect(popover.style.right).toBe('0px');
    });

    it('moves with a target that has scrolled off screen', async () => {
      vi.useFakeTimers();
      const { popover, target, place } = popoverAndTarget();
      const driver = createDriver();
      run(driver, [previousStep]);
      highlighted(driver, target);
      place({ top: -500, bottom: -420, left: 640, right: 800, width: 160, height: 80 });

      window.dispatchEvent(new Event('scroll'));
      await vi.advanceTimersByTimeAsync(16);

      expect(popover.style.top).toBe('-400px');
      expect(popover.style.left).toBe('640px');
      expect(popover.style.right).toBe('auto');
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

  describe('edit assignment step', () => {
    it('blocks the edit pencil only while that step is highlighting it', () => {
      grantRole(ROLES.ADMIN);
      const driver = createDriver();
      run(driver, [
        { element: '[data-wizard="assignment-card"]', popover: { title: 'Status' } },
        { element: '[data-wizard="edit-assignment"]', popover: { title: 'Edit an assignment' } },
      ]);

      const [status, edit] = configuredSteps(driver);
      expect(status?.disableActiveInteraction).toBeUndefined();
      expect(edit?.disableActiveInteraction).toBe(true);
    });
  });

  describe('permission levels', () => {
    const groupsTour: Array<DriveStep> = [
      {
        element: '[data-wizard="nav-groups"]',
        popover: {
          title: 'Groups',
          description:
            'This page shows all the groups in this site and lets you create new ones. You need to create groups before you can add users or make assignments, so this is a good starting point.',
        },
      },
      { element: '[data-wizard="create-group"]', popover: { title: 'Create a group' } },
      { element: '[data-wizard="group-type"]', popover: { title: 'Choose a group type' } },
      { element: '[data-wizard="create-group-parent-school"]', popover: { title: 'Classes need a specified school' } },
      { element: '[data-wizard="group-name"]', popover: { title: 'Names must be unique' } },
    ];

    const assignmentsTour: Array<DriveStep> = [
      {
        element: '[data-wizard="assignment-card"]',
        popover: {
          title: 'Assignment status',
          description:
            'If creating or editing an assignment fails, you can try again. If it fails persistently, create a support ticket on Freshdesk for help.',
        },
      },
      { element: '[data-wizard="edit-assignment"]', popover: { title: 'Edit an assignment' } },
    ];

    it('keeps creating groups and editing assignments for a site admin', () => {
      grantRole(ROLES.SITE_ADMIN);
      const driver = createDriver();
      run(driver, [...groupsTour, ...assignmentsTour]);

      const titles = configuredSteps(driver).map((step) => step.popover?.title);
      expect(titles).toContain('Create a group');
      expect(titles).toContain('Choose a group type');
      expect(titles).toContain('Edit an assignment');
      expect(configuredSteps(driver)[0]?.popover?.description).toContain('lets you create new ones');
    });

    it('drops creating groups for an admin, and keeps editing assignments', () => {
      grantRole(ROLES.ADMIN);
      const driver = createDriver();
      run(driver, [...groupsTour, ...assignmentsTour]);

      const titles = configuredSteps(driver).map((step) => step.popover?.title);
      expect(titles).not.toContain('Create a group');
      expect(titles).not.toContain('Choose a group type');
      expect(titles).not.toContain('Classes need a specified school');
      expect(titles).not.toContain('Names must be unique');
      expect(titles).toContain('Edit an assignment');
      expect(configuredSteps(driver)[0]?.popover?.description).toBe(
        'This page shows all the groups in this site. Groups need to exist before users can be added or assignments can be made, so this is a good starting point.',
      );
    });

    it('drops creating groups and editing assignments for a research assistant', () => {
      grantRole(ROLES.RESEARCH_ASSISTANT);
      const driver = createDriver();
      run(driver, [
        ...assignmentsTour,
        {
          element: '[data-wizard="nav-users"]',
          popover: {
            title: 'Add Users',
            description:
              'This page allows you to add users. Users must be added to an existing group—go back to create the relevant group(s) if needed.',
          },
        },
        {
          element: '[data-wizard="nav-users"]',
          popover: {
            title: 'Link Users',
            description: 'This page allows you to link users. You must create groups and add users before linking.',
          },
        },
        { element: '[data-wizard="add-researcher"]', popover: { title: 'Add a researcher' } },
        { popover: { title: 'New researchers must set their own password' } },
      ]);

      const steps = configuredSteps(driver);
      const titles = steps.map((step) => step.popover?.title);
      expect(titles).not.toContain('Edit an assignment');
      expect(titles).not.toContain('Add a researcher');
      expect(titles).not.toContain('New researchers must set their own password');
      expect(steps[0]?.popover?.description).toBe(
        'If an assignment stays failed, create a support ticket on Freshdesk for help.',
      );
      expect(steps[1]?.popover?.description).toBe(
        'This page allows you to add users. Users must be added to an existing group.',
      );
      expect(steps[2]?.popover?.description).toBe(
        'This page allows you to link users. Groups and users need to exist before you can link them.',
      );
    });
  });

  describe('before the tour starts', () => {
    it('runs a synchronous handler and then starts', () => {
      const handler = vi.fn();
      cleanups.push(registerWizardBeforeStart(handler));
      const driver = createDriver();
      run(driver, [previousStep]);

      expect(handler).toHaveBeenCalledOnce();
      expect(driver.drive).toHaveBeenCalledOnce();
    });

    it('waits for an asynchronous handler before starting', async () => {
      const driver = createDriver();
      let driveCallsDuringHandler = -1;
      cleanups.push(
        registerWizardBeforeStart(async () => {
          driveCallsDuringHandler = driver.drive.mock.calls.length;
          await Promise.resolve();
        }),
      );

      run(driver, [previousStep]);

      expect(driver.drive).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(driver.drive).toHaveBeenCalledOnce());
      expect(driveCallsDuringHandler).toBe(0);
    });

    it('does not run handlers when there are no steps', () => {
      const handler = vi.fn();
      cleanups.push(registerWizardBeforeStart(handler));
      const driver = createDriver();
      runWizard({ driver: driver as unknown as Driver, force: true });

      expect(handler).not.toHaveBeenCalled();
      expect(driver.drive).not.toHaveBeenCalled();
    });
  });

  describe('welcome tour', () => {
    it('shows the welcome step in the centre, with no page highlight', () => {
      const driver = createDriver();
      run(driver, [
        { element: '[data-wizard="home-admin"]', popover: { title: 'Welcome' } },
        { element: '[data-wizard="nav-logo"]', popover: { title: 'Logo' } },
      ]);

      const [welcome, logo] = configuredSteps(driver);
      expect(welcome?.element).toBeUndefined();
      expect(logo?.element).toBe('[data-wizard="nav-logo"]');
    });

    it('auto-starts once per signed-in user, not once per browser', () => {
      signIn('user-a');
      const first = createDriver();
      runWizard({ driver: first as unknown as Driver, steps: [previousStep] });
      expect(first.drive).toHaveBeenCalledOnce();

      const config = first.setConfig.mock.calls[0]?.[0] as { onDestroyed: () => void };
      config.onDestroyed();

      const again = createDriver();
      runWizard({ driver: again as unknown as Driver, steps: [previousStep] });
      expect(again.drive).not.toHaveBeenCalled();

      const replay = createDriver();
      runWizard({ driver: replay as unknown as Driver, force: true, steps: [previousStep] });
      expect(replay.drive).toHaveBeenCalledOnce();

      signIn('user-b');
      const other = createDriver();
      runWizard({ driver: other as unknown as Driver, steps: [previousStep] });
      expect(other.drive).toHaveBeenCalledOnce();
    });
  });

  describe('fetchWizardSteps', () => {
    const steps: Array<DriveStep> = [{ element: '[data-wizard="home-admin"]', popover: { title: 'Welcome' } }];

    const okResponse = (data: unknown) => ({ ok: true, json: () => Promise.resolve(data) }) as Response;
    const notOkResponse = (status = 404) => ({ ok: false, status, json: () => Promise.resolve(null) }) as Response;
    const unparseableResponse = () =>
      ({ ok: true, json: () => Promise.reject(new SyntaxError('Unexpected end of JSON input')) }) as Response;
    const bodyReadErrorResponse = () =>
      ({ ok: true, json: () => Promise.reject(new TypeError('network error')) }) as Response;

    // The remote cache is module-level and persists across tests, so each test
    // uses its own name.
    const currentSteps = () => useLevanteStore().wizardSteps;

    const deferred = <T>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };

    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('ignores an empty wizard name without fetching', async () => {
      const result = await fetchWizardSteps('   ');

      expect(result).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('stores fetched steps and serves repeat calls from cache', async () => {
      fetchMock.mockResolvedValue(okResponse(steps));

      const first = await fetchWizardSteps('home-success');

      expect(first).toEqual(steps);
      expect(currentSteps()).toEqual(steps);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(`${LEVANTE_TRANSLATIONS}/wizards/home-success.json`);

      await fetchWizardSteps('home-success');

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(currentSteps()).toEqual(steps);
    });

    it('caches a missing wizard file so repeat navigations do not re-fetch', async () => {
      fetchMock.mockResolvedValue(notOkResponse());

      const first = await fetchWizardSteps('missing-tour');

      expect(first).toBeNull();
      expect(currentSteps()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();

      await fetchWizardSteps('missing-tour');

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(currentSteps()).toEqual([]);
    });

    it('does not cache a transient HTTP error, so a later navigation retries', async () => {
      fetchMock.mockResolvedValueOnce(notOkResponse(503));

      const first = await fetchWizardSteps('server-error-tour');

      expect(first).toBeNull();
      expect(currentSteps()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();

      fetchMock.mockResolvedValueOnce(okResponse(steps));
      const second = await fetchWizardSteps('server-error-tour');

      expect(second).toEqual(steps);
      expect(currentSteps()).toEqual(steps);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('caches malformed wizard JSON as no steps', async () => {
      fetchMock.mockResolvedValue(okResponse('not an object'));

      await fetchWizardSteps('malformed-tour');

      expect(currentSteps()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();

      await fetchWizardSteps('malformed-tour');

      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('caches an empty or unparseable file as no steps, without logging', async () => {
      const captureSpy = vi.spyOn(logger, 'capture').mockImplementation(() => {});
      fetchMock.mockResolvedValue(unparseableResponse());

      const first = await fetchWizardSteps('empty-tour');

      expect(first).toBeNull();
      expect(currentSteps()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(captureSpy).not.toHaveBeenCalled();

      await fetchWizardSteps('empty-tour');

      expect(fetchMock).toHaveBeenCalledOnce();

      captureSpy.mockRestore();
    });

    it('does not cache a dropped-connection body read, so a later navigation retries', async () => {
      fetchMock.mockResolvedValueOnce(bodyReadErrorResponse());

      const first = await fetchWizardSteps('body-drop-tour');

      expect(first).toBeNull();
      expect(currentSteps()).toEqual([]);
      expect(fetchMock).toHaveBeenCalledOnce();

      fetchMock.mockResolvedValueOnce(okResponse(steps));
      const second = await fetchWizardSteps('body-drop-tour');

      expect(second).toEqual(steps);
      expect(currentSteps()).toEqual(steps);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not cache a network error, so a later navigation retries', async () => {
      const captureSpy = vi.spyOn(logger, 'capture').mockImplementation(() => {});
      fetchMock.mockRejectedValueOnce(new Error('network down'));

      const first = await fetchWizardSteps('flaky-tour');

      expect(first).toBeNull();
      expect(currentSteps()).toEqual([]);
      expect(captureSpy).toHaveBeenCalledOnce();

      fetchMock.mockResolvedValueOnce(okResponse(steps));
      const second = await fetchWizardSteps('flaky-tour');

      expect(second).toEqual(steps);
      expect(currentSteps()).toEqual(steps);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      captureSpy.mockRestore();
    });

    it('clears the previous route steps up front, before the new route resolves', async () => {
      useLevanteStore().setWizardSteps([{ element: '[data-wizard="old"]', popover: { title: 'Old' } }]);

      const pending = deferred<Response>();
      fetchMock.mockReturnValueOnce(pending.promise);

      const inFlight = fetchWizardSteps('fresh-tour');

      // Cleared synchronously, so a consumer reacting to wizardSteps can't
      // auto-start a stale tour.
      expect(currentSteps()).toEqual([]);

      pending.resolve(okResponse(steps));
      await inFlight;

      expect(currentSteps()).toEqual(steps);
    });

    it('ignores a stale response that resolves after a newer request', async () => {
      const stepsA: Array<DriveStep> = [{ element: '[data-wizard="a"]', popover: { title: 'A' } }];
      const stepsB: Array<DriveStep> = [{ element: '[data-wizard="b"]', popover: { title: 'B' } }];
      const a = deferred<Response>();
      const b = deferred<Response>();
      fetchMock.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);

      // Navigate A then B while A is still in flight.
      const pendingA = fetchWizardSteps('stale-a');
      const pendingB = fetchWizardSteps('stale-b');

      // The newer request (B) resolves first and owns the store.
      b.resolve(okResponse(stepsB));
      await pendingB;
      expect(currentSteps()).toEqual(stepsB);

      // The older request (A) resolves later: it must not overwrite the
      // current page's steps.
      a.resolve(okResponse(stepsA));
      await pendingA;
      expect(currentSteps()).toEqual(stepsB);
    });
  });
});
