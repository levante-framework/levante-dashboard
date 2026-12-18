import { PermissionService, ROLES, type Role, type UserRole } from '@levante-framework/permissions-core';
import { type Config, type Driver, type DriverHook, type DriveStep, driver as driverjs } from 'driver.js';
import { storeToRefs } from 'pinia';
import { LEVANTE_TRANSLATIONS } from '@/constants/bucket';
import { logger } from '@/logger';
import { useAuthStore } from '@/store/auth';
import { useLevanteStore } from '@/store/levante';

const welcomeTarget = '[data-wizard="home-admin"]';
const editAssignmentTarget = '[data-wizard="edit-assignment"]';
const remoteCache = new Map<string, Array<DriveStep>>();

// Navigations share a single wizardSteps store, and requests can resolve out
// of order. Each fetchWizardSteps call claims the next id; only the latest may
// write the store, so a slower earlier response can still fill the
// (route-keyed) cache but never clobber the current page's steps.
let latestWizardRequestId = 0;

const tourDismissedValue = 'true';
const tourDismissedKey = (userId: string) => `levanteTourDismissed:${userId}`;

const isTourDismissed = (userId: string | undefined): boolean =>
  Boolean(userId && localStorage.getItem(tourDismissedKey(userId))?.toLowerCase() === tourDismissedValue);

export const dismissWizard = (userId?: string) => {
  const id = userId ?? useAuthStore().getUid();
  if (!id) return;
  localStorage.setItem(tourDismissedKey(id), tourDismissedValue);
};

// The welcome step targets the whole home page, so driver only darkens the menu bar above it.
// Dropping the target makes that step a centered popover on a full-page overlay.
const centerWelcomeStep = (step: DriveStep): DriveStep =>
  step.element === welcomeTarget ? { ...step, element: undefined } : step;

// The edit pencil stays inside the highlight cutout, so a click opens the editor and leaves the tour.
// Block that control only while this step is showing it.
const lockEditAssignment = (step: DriveStep): DriveStep =>
  step.element === editAssignmentTarget ? { ...step, disableActiveInteraction: true } : step;

// Same gates as the buttons. Create Group and Add Researcher use PermissionGuard, which shows the
// control whenever the new permissions are off. The edit pencil checks the role directly, so it
// stays hidden until the signed-in user is at least an admin.
const permissions = new PermissionService();
const createGroupTargets = new Set([
  '[data-wizard="create-group"]',
  '[data-wizard="group-type"]',
  '[data-wizard="create-group-parent-school"]',
  '[data-wizard="group-name"]',
]);
const addResearcherTarget = '[data-wizard="add-researcher"]';
const newResearcherStep = 'New researchers must set their own password';

const knownRoles = new Set<string>(Object.values(ROLES));
const isRole = (value: string): value is Role => knownRoles.has(value);

const signedInRole = (): Role | null => {
  const auth = useAuthStore();
  if (!auth.shouldUsePermissions || !auth.currentSite || !auth.userData?.roles) return null;
  const roles: Array<UserRole> = auth.userData.roles.flatMap((role) =>
    isRole(role.role) ? [{ siteId: role.siteId, role: role.role }] : [],
  );
  return permissions.getUserSiteRole({ uid: auth.getUid() ?? '', email: '', roles }, auth.currentSite);
};

const meetsRole = (required: Role): boolean => {
  const role = signedInRole();
  return role ? permissions.hasMinimumRole(role, required) : false;
};

const canCreateGroup = (): boolean => !useAuthStore().shouldUsePermissions || meetsRole(ROLES.SITE_ADMIN);
const canEditAssignment = (): boolean => meetsRole(ROLES.ADMIN);
const canAddResearcher = (): boolean => !useAuthStore().shouldUsePermissions || meetsRole(ROLES.ADMIN);

const withDescription = (step: DriveStep, description: string): DriveStep => ({
  ...step,
  popover: { ...step.popover, description },
});

const replaceDescription = (step: DriveStep, from: string, to: string): DriveStep => {
  const description = step.popover?.description;
  if (!description?.includes(from)) return step;
  return withDescription(step, description.replace(from, to));
};

// The tour file is the same for every role. Drop steps for controls this role cannot use, and
// reword the steps that would otherwise tell them to do that action.
const stepForCurrentUser = (step: DriveStep): DriveStep | undefined => {
  const element = typeof step.element === 'string' ? step.element : undefined;
  if (element && createGroupTargets.has(element) && !canCreateGroup()) return undefined;
  if (element === editAssignmentTarget && !canEditAssignment()) return undefined;
  if ((element === addResearcherTarget || step.popover?.title === newResearcherStep) && !canAddResearcher()) {
    return undefined;
  }

  let visible = step;
  if (!canCreateGroup()) {
    visible = replaceDescription(
      visible,
      ' and lets you create new ones. You need to create groups before you can add users or make assignments',
      '. Groups need to exist before users can be added or assignments can be made',
    );
    visible = replaceDescription(
      visible,
      'Users must be added to an existing group—go back to create the relevant group(s) if needed.',
      'Users must be added to an existing group.',
    );
    visible = replaceDescription(
      visible,
      'You must create groups and add users before linking.',
      'Groups and users need to exist before you can link them.',
    );
  }
  if (!canEditAssignment()) {
    visible = replaceDescription(
      visible,
      'If creating or editing an assignment fails, you can try again. If it fails persistently, create a support ticket on Freshdesk for help.',
      'If an assignment stays failed, create a support ticket on Freshdesk for help.',
    );
  }
  return visible;
};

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

// Pages register work that has to finish before a tour starts (for example, showing the tab
// that owns the tour targets). Async handlers delay the start until they settle.
const beforeStartHandlers = new Set<() => void | Promise<void>>();

export const registerWizardBeforeStart = (handler: () => void | Promise<void>): (() => void) => {
  beforeStartHandlers.add(handler);
  return () => {
    beforeStartHandlers.delete(handler);
  };
};

// Markup the orchestration below reaches into. Centralized as a single source of truth so a contract
// test can mount the real components and assert these still resolve (see index.selectors.test.ts) —
// otherwise a class/attr rename turns a tour into a silent no-op. The comment beside each app-owned
// selector names its component; `selectOption` and `popover` track PrimeVue and driver.js internals.
export const WIZARD_SELECTORS = {
  taskPicker: '[data-wizard="task-picker"]', // TaskPicker.vue
  selectedTasks: '[data-wizard="selected-tasks"]', // TaskPicker.vue
  taskGroup: '.task-section-group', // TaskPicker.vue
  taskName: '.task-section-task-name', // TaskPicker.vue
  taskSelect: '[data-cy="selected-variant"]', // VariantCard.vue (picker chevron)
  variantCard: '.variant-card', // VariantCard.vue
  variantName: 'span.font-bold', // VariantCard.vue (task name)
  variantRemove: '.variant-card-control--close', // VariantCard.vue
  footer: 'footer.footer', // Footer.vue
  selectOption: '.p-select-option', // PrimeVue Select
  popover: '.driver-popover', // driver.js
} as const;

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
  const option = Array.from(document.querySelectorAll<HTMLElement>(WIZARD_SELECTORS.selectOption)).find(
    (el) => el.textContent?.trim() === text,
  );
  if (!option) return;
  // PrimeVue Select picks an option on mousedown (its click handler only stops propagation).
  option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  await wait(selectOptionWaitMs);
};

// `data.addTasks` (task names, e.g. ["Instructions", "Math"]) picks the first listed variant of each
// task in the task picker. Like `selectOption` it runs on Next from the step before. The wizard
// remembers what it added. `data.clearAddedTasks` removes only those tasks, and only after Next has
// moved on: that step is highlighting them, so removing them first sends the popover to the corner.
// The end of the tour removes them too. Tasks the user picked are left alone.
const addTasksWaitMs = 300;
const addedTaskNames: Array<string> = [];

const addTasksFor = (step: DriveStep): Array<string> | undefined => {
  const names = step.data?.addTasks;
  return Array.isArray(names) && names.every((name) => typeof name === 'string') ? names : undefined;
};

const selectedTaskCard = (name: string): HTMLElement | undefined =>
  Array.from(
    document.querySelectorAll<HTMLElement>(`${WIZARD_SELECTORS.selectedTasks} ${WIZARD_SELECTORS.variantCard}`),
  ).find((card) => card.querySelector(WIZARD_SELECTORS.variantName)?.textContent?.trim() === name);

const runAddTasks = async (names: Array<string>) => {
  let added = false;
  for (const name of names) {
    if (selectedTaskCard(name)) continue;
    const group = Array.from(
      document.querySelectorAll<HTMLElement>(`${WIZARD_SELECTORS.taskPicker} ${WIZARD_SELECTORS.taskGroup}`),
    ).find((el) => el.querySelector(WIZARD_SELECTORS.taskName)?.textContent?.trim() === name);
    const select = group?.querySelector<HTMLElement>(WIZARD_SELECTORS.taskSelect);
    if (!select) continue;
    select.click();
    addedTaskNames.push(name);
    added = true;
  }
  if (added) await wait(addTasksWaitMs);
};

const removeAddedTasks = (): boolean => {
  let removed = false;
  for (const name of addedTaskNames.splice(0)) {
    const remove = selectedTaskCard(name)?.querySelector<HTMLElement>(WIZARD_SELECTORS.variantRemove);
    if (!remove) continue;
    remove.click();
    removed = true;
  }
  return removed;
};

const runClearAddedTasks = async () => {
  if (removeAddedTasks()) await wait(addTasksWaitMs);
};

// Each step's Next runs the actions declared on the following step, then advances. `clearAddedTasks`
// waits until after that advance, so the popover has left the tasks before they are removed. With no
// handler of its own, driver's default Next is used.
//
// This runs on the already role-filtered list (see `stepForCurrentUser`), so the action attaches to
// whatever step actually precedes the one declaring it. The one case that would break: a step
// declaring `clickBefore`/`selectOption`/`addTasks` that ends up first after filtering has no
// predecessor to fire its setup. Authoring constraint: don't place a role-gated step (create-group,
// edit-assignment, add-researcher) immediately before an action-bearing step. In practice those live
// in different per-page tours, so it can't happen today.
const withNextActions = (steps: Array<DriveStep>): Array<DriveStep> =>
  steps.map((step, index) => {
    const registered = typeof step.element === 'string' ? nextClickByElement.get(step.element) : undefined;
    const own = registered ?? step.popover?.onNextClick;
    const next = steps[index + 1];
    const clearAddedTasks = step.data?.clearAddedTasks === true;
    const selectOption = next ? selectOptionFor(next) : undefined;
    const clickBefore = next ? clickBeforeSelector(next) : undefined;
    const addTasks = next ? addTasksFor(next) : undefined;

    const onNextClick: OnNextClick | undefined =
      clearAddedTasks || selectOption || clickBefore || addTasks
        ? async (element, current, opts) => {
            if (selectOption) await runSelectOption(selectOption);
            if (clickBefore) await runClickBefore(clickBefore);
            if (addTasks) await runAddTasks(addTasks);
            if (own) await own(element, current, opts);
            else opts.driver.moveNext();
            // Let the advance paint against the tasks, then remove them.
            if (clearAddedTasks) {
              await wait(0);
              await runClearAddedTasks();
            }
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

export const fetchWizardSteps = async (wizard: string) => {
  if (!wizard.trim().length) return null;

  // Claim this request's id up front; writes below are skipped once a newer
  // request supersedes it.
  const requestId = ++latestWizardRequestId;
  const isStale = () => requestId !== latestWizardRequestId;

  const levanteStore = useLevanteStore();
  const { setWizardSteps } = levanteStore;

  // This navigation owns the store now: drop the previous route's steps (which
  // also persist across reloads) up front so a consumer that reacts to
  // wizardSteps — e.g. the Home auto-start — can't start a tour with another
  // page's steps while this request is in flight. A cache hit repopulates
  // synchronously just below, so cached routes don't flicker.
  setWizardSteps([]);

  const filename = wizard.replace(/\.json$/, '');
  const cached = remoteCache.get(filename);
  if (cached) {
    // Resolved synchronously before any await, so this request is always the
    // latest here.
    setWizardSteps(cached);
    return cached;
  }

  const url = `${LEVANTE_TRANSLATIONS}/wizards/${filename}.json`;

  // A definitive "no wizard for this route" (missing file or malformed JSON):
  // cache it so repeat navigations don't re-fetch. Caching is route-keyed and
  // always safe; only the store write is gated on this still being the latest
  // request.
  const cacheMiss = () => {
    remoteCache.set(filename, []);
    if (!isStale()) clearWizardSteps();
    return null;
  };

  // A transient failure (network error, 5xx, 429, …): leave the cache
  // untouched so a later navigation retries, and only clear the store if this
  // is still the latest request.
  const transientFailure = () => {
    if (!isStale()) clearWizardSteps();
    return null;
  };

  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    // Network failure: log for triage and retry on a later navigation.
    logger.capture('Failed to fetch wizard steps', { error });
    return transientFailure();
  }

  if (!response.ok) {
    // Only a missing file (404/410) is a stable miss worth caching; other HTTP
    // errors may be temporary, so treat them as transient and retry rather
    // than caching an empty result.
    const isMissing = response.status === 404 || response.status === 410;
    return isMissing ? cacheMiss() : transientFailure();
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    // A SyntaxError means the file is present but not valid JSON — a stable
    // miss worth caching. Any other rejection (e.g. the connection dropping
    // mid-body) is transient, so retry instead.
    return error instanceof SyntaxError ? cacheMiss() : transientFailure();
  }
  if (!data || typeof data !== 'object') return cacheMiss();

  const steps = data as Array<DriveStep>;
  remoteCache.set(filename, steps);
  if (!isStale()) setWizardSteps(steps);

  return data;
};

export const resolveWizardSteps = (...sources: Array<Array<DriveStep> | undefined>): Array<DriveStep> | undefined =>
  sources.find((source) => (source?.length ?? 0) > 0);

// The fixed footer paints above the highlighted element (driver's overlay leaves a hole, but does not
// raise the element), so scroll the page up when the target's bottom edge sits under the footer.
const footerClearancePx = 16;
const scrollAboveFooter = (element: Element | undefined) => {
  if (!(element instanceof HTMLElement)) return;
  const footerHeight = document.querySelector(WIZARD_SELECTORS.footer)?.getBoundingClientRect().height ?? 0;
  const rect = element.getBoundingClientRect();
  const overlap = rect.bottom - (window.innerHeight - footerHeight);
  if (overlap <= 0) return;
  // Never scroll the top of the target off screen.
  const scrollBy = Math.min(overlap + footerClearancePx, rect.top - footerClearancePx);
  if (scrollBy > 0) window.scrollBy({ top: scrollBy });
};

// Driver keeps the popover inside the viewport. Once the target scrolls out of view, that clamp
// leaves the popover at the top-right (also its stylesheet default). Place it beside the target
// instead, even when that position is off screen, so it travels with the target.
const popoverGap = 20;

const targetOffScreen = (rect: DOMRect) =>
  rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth;

const alignedTo = (start: number, end: number, size: number, align: string | undefined) => {
  if (align === 'end') return end - size;
  if (align === 'center') return start + (end - start) / 2 - size / 2;
  return start;
};

const stickPopoverToTarget = (element: Element | undefined, step: DriveStep | undefined) => {
  if (!(element instanceof HTMLElement) || element.id === 'driver-dummy-element') return;
  const popover = document.querySelector(WIZARD_SELECTORS.popover);
  if (!(popover instanceof HTMLElement)) return;
  const rect = element.getBoundingClientRect();
  if (!targetOffScreen(rect)) return;

  const pop = popover.getBoundingClientRect();
  const side = step?.popover?.side ?? 'bottom';
  const align = step?.popover?.align;
  let top = rect.bottom + popoverGap;
  let left = alignedTo(rect.left, rect.right, pop.width, align);
  if (side === 'top') top = rect.top - pop.height - popoverGap;
  else if (side === 'left' || side === 'right') {
    top = alignedTo(rect.top, rect.bottom, pop.height, align);
    left = side === 'left' ? rect.left - pop.width - popoverGap : rect.right + popoverGap;
  }

  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;
  popover.style.bottom = 'auto';
  popover.style.right = 'auto';
};

interface RunWizardOptions {
  config?: Config;
  driver?: Driver;
  force?: boolean;
  steps?: Array<DriveStep>;
}

export const runWizard = ({ config = {}, driver = driverjs(), force = false, steps = [] }: RunWizardOptions = {}) => {
  const levanteStore = useLevanteStore();
  const { wizardSteps } = storeToRefs(levanteStore);
  const userId = useAuthStore().getUid();

  if (!force && isTourDismissed(userId)) return;

  let followed: { element: Element | undefined; step: DriveStep | undefined } | undefined;
  let followFrame = 0;
  const followOnScroll = () => {
    window.cancelAnimationFrame(followFrame);
    followFrame = window.requestAnimationFrame(() => stickPopoverToTarget(followed?.element, followed?.step));
  };

  // Our hooks must always run (they clean up listeners/state and position the popover), so they go
  // after `...config` and call through to any caller-provided hook rather than letting it replace them.
  const onDestroyed: DriverHook = (element, step, opts) => {
    window.cancelAnimationFrame(followFrame);
    window.removeEventListener('scroll', followOnScroll, true);
    followed = undefined;
    removeAddedTasks();
    dismissWizard(userId);
    config.onDestroyed?.(element, step, opts);
  };
  const onHighlighted: DriverHook = (element, step, opts) => {
    followed = { element, step };
    scrollAboveFooter(element);
    stickPopoverToTarget(element, step);
    config.onHighlighted?.(element, step, opts);
  };

  const defaultConfig = {
    popoverClass: 'djs-levante-theme',
    ...config,
    onDestroyed,
    onHighlighted,
  };

  const resolvedSteps = resolveWizardSteps(wizardSteps.value, steps, config.steps);
  if (!resolvedSteps) return;
  const visibleSteps = resolvedSteps.flatMap((step) => {
    const visible = stepForCurrentUser(step);
    return visible ? [visible] : [];
  });
  if (!visibleSteps.length) return;

  const begin = () => {
    driver.setConfig({
      ...defaultConfig,
      steps: withNextActions(visibleSteps).map(centerWelcomeStep).map(lockEditAssignment),
    });

    driver.drive();
    window.addEventListener('scroll', followOnScroll, true);
  };

  const pending = [...beforeStartHandlers].flatMap((handler) => {
    const result = handler();
    return result instanceof Promise ? [result] : [];
  });
  if (pending.length) void Promise.all(pending).then(begin, begin);
  else begin();
};
