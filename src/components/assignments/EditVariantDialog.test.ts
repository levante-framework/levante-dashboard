import { mount, type VueWrapper } from '@vue/test-utils';
import PrimeVue from 'primevue/config';
import PvInputNumber from 'primevue/inputnumber';
import PvSelect from 'primevue/select';
import PvToggleSwitch from 'primevue/toggleswitch';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import EditVariantDialog from '@/components/assignments/EditVariantDialog.vue';
import type { ConditionsStructure } from '@/types/assignmentConditions';
import type { RoarUserType } from '@/types/userType';

const createAssessment = (conditions: ConditionsStructure, taskId = 'test-task', validUserTypes?: RoarUserType[]) => ({
  id: 'test-variant-1',
  task: { id: taskId, name: 'Test Task', image: '/test-image.jpg', ...(validUserTypes ? { validUserTypes } : {}) },
  variant: { name: 'Test Variant', conditions },
});

const mountOptions = {
  global: {
    plugins: [PrimeVue],
    // Render teleported dialog content inline so it can be queried via the wrapper.
    stubs: { teleport: true },
    directives: {
      tooltip: { mounted() {}, updated() {} },
    },
  },
};

const openDialog = async (wrapper: VueWrapper) => {
  await wrapper.find('[data-cy="button-edit-variant"]').trigger('click');
  await nextTick();
};

const selectLabels = (wrapper: VueWrapper) => wrapper.findAll('.p-select-label').map((el) => el.text());

const ageInputValues = (wrapper: VueWrapper) =>
  wrapper.findAllComponents(PvInputNumber).map((input) => input.props('modelValue'));

// Narrows findAllComponents(...)[i] to a defined wrapper, failing loudly if absent.
const nthComponent = <T>(components: T[], index: number): T => {
  const component = components[index];
  if (component === undefined) throw new Error(`Expected a component at index ${index}`);
  return component;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('stored condition rendering (regression #1013)', () => {
  it('reads assigned conditions from the variant when re-opening after an edit', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        // Conditions live on the variant (as written back by updateVariant),
        // not in preExistingAssessmentInfo.
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'age', op: 'GREATER_THAN', value: '5' }] },
        }),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    expect(wrapper.text()).toContain('Age is');
    expect(selectLabels(wrapper)).toContain('Greater Than or Equal');
    expect(ageInputValues(wrapper)).toEqual([6, 0]);

    wrapper.unmount();
  });

  it('adds an age row with an empty condition and years and months', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
        }),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-assigned-condition"]').trigger('click');
    await nextTick();

    expect(wrapper.text()).toContain('Age is');
    expect(selectLabels(wrapper)).toContain('Condition');
    expect(ageInputValues(wrapper)).toEqual([null, null]);

    wrapper.unmount();
  });

  it('round-trips stored string conditions through save without object conversion', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
    });

    wrapper.unmount();
  });

  it('blocks saving when duplicate userType conditions are present', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: {
            op: 'AND',
            conditions: [
              { field: 'userType', op: 'EQUAL', value: 'student' },
              { field: 'userType', op: 'EQUAL', value: 'student' },
            ],
          },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Duplicate User Type conditions in Assigned Conditions');

    wrapper.unmount();
  });
});

describe('age years and months', () => {
  it('loads an ageMonths rule of 66 as 5 years and 6 months and saves it unchanged', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'EQUAL', value: 66 }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    expect(wrapper.text()).toContain('Age is');
    expect(selectLabels(wrapper)).toContain('Equal');
    expect(ageInputValues(wrapper)).toEqual([5, 6]);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'EQUAL', value: 66 },
          { field: 'userType', op: 'EQUAL', value: 'student' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('keeps months when years is cleared, and years when months is cleared', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'EQUAL', value: 66 }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    const inputs = () => wrapper.findAllComponents(PvInputNumber);

    nthComponent(inputs(), 0).vm.$emit('update:modelValue', null);
    await nextTick();
    expect(ageInputValues(wrapper)).toEqual([null, 6]);

    nthComponent(inputs(), 0).vm.$emit('update:modelValue', 7);
    await nextTick();
    expect(ageInputValues(wrapper)).toEqual([7, 6]);

    nthComponent(inputs(), 1).vm.$emit('update:modelValue', null);
    await nextTick();
    expect(ageInputValues(wrapper)).toEqual([7, null]);

    nthComponent(inputs(), 1).vm.$emit('update:modelValue', 10);
    await nextTick();

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'EQUAL', value: 94 },
          { field: 'userType', op: 'EQUAL', value: 'student' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('fills a blank months box with 0 on save when years is set', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['student']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-assigned-condition"]').trigger('click');
    await nextTick();

    wrapper.findComponent(PvSelect).vm.$emit('update:modelValue', 'GREATER_THAN');
    await nextTick();
    nthComponent(wrapper.findAllComponents(PvInputNumber), 0).vm.$emit('update:modelValue', 5);
    await nextTick();
    expect(ageInputValues(wrapper)).toEqual([5, null]);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'ageMonths', op: 'GREATER_THAN', value: 60 },
        ],
      },
    });

    wrapper.unmount();
  });

  it('blocks saving when years is left blank', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['student']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-assigned-condition"]').trigger('click');
    await nextTick();

    wrapper.findComponent(PvSelect).vm.$emit('update:modelValue', 'GREATER_THAN');
    await nextTick();
    nthComponent(wrapper.findAllComponents(PvInputNumber), 1).vm.$emit('update:modelValue', 6);
    await nextTick();
    expect(ageInputValues(wrapper)).toEqual([null, 6]);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Missing fields in Assigned Conditions');

    wrapper.unmount();
  });

  it('keeps the years and months on screen when a not-equal year comparison changes', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'age', op: 'NOT_EQUAL', value: '5' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    expect(selectLabels(wrapper)).toContain('Not Equal');
    expect(ageInputValues(wrapper)).toEqual([5, 0]);

    wrapper.findComponent(PvSelect).vm.$emit('update:modelValue', 'GREATER_THAN');
    await nextTick();

    expect(ageInputValues(wrapper)).toEqual([5, 0]);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'GREATER_THAN', value: 60 },
          { field: 'userType', op: 'EQUAL', value: 'student' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('saves a legacy greater-than year as the start of the next year', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'age', op: 'GREATER_THAN', value: '5' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    expect(ageInputValues(wrapper)).toEqual([6, 0]);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: 72 },
          { field: 'userType', op: 'EQUAL', value: 'student' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('loads age equal to 5 as 60 months up to the start of year 6', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'age', op: 'EQUAL', value: '5' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    expect(selectLabels(wrapper)).toContain('Greater Than or Equal');
    expect(selectLabels(wrapper)).toContain('Less Than');
    expect(ageInputValues(wrapper)).toEqual([5, 0, 6, 0]);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: 60 },
          { field: 'ageMonths', op: 'LESS_THAN', value: 72 },
          { field: 'userType', op: 'EQUAL', value: 'student' },
        ],
      },
    });

    wrapper.unmount();
  });
});

describe('LEVANTE default userType condition', () => {
  it('injects a default child condition for non-survey tasks with no stored conditions', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
    });

    wrapper.unmount();
  });

  it('injects a default caregiver condition for the adult-reasoning task', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'adult-reasoning'),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'parent' }] },
    });

    wrapper.unmount();
  });

  it('injects a default teacher condition for the teacher-survey task', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'teacher-survey'),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'teacher' }] },
    });

    wrapper.unmount();
  });

  it('injects a default caregiver condition for the caregiver-survey task', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'caregiver-survey'),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'parent' }] },
    });

    wrapper.unmount();
  });

  it('does not duplicate the default when an identical condition is already stored', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
    });

    wrapper.unmount();
  });
});

describe('validUserTypes default conditions', () => {
  it('seeds a single validUserType condition and saves it with op AND', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['teacher']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'teacher' }] },
    });

    wrapper.unmount();
  });

  it('re-seeds the default userType condition after reset', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['teacher']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    const resetButton = wrapper.findAll('button').find((button) => button.text().includes('Reset'));
    expect(resetButton).toBeTruthy();
    await resetButton?.trigger('click');
    await nextTick();

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'teacher' }] },
    });

    wrapper.unmount();
  });

  it('seeds multiple validUserTypes and saves them OR-ed together', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['student', 'parent']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'OR',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'userType', op: 'EQUAL', value: 'parent' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('de-duplicates repeated validUserTypes into a single AND condition', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['student', 'student']),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
    });

    wrapper.unmount();
  });

  it('ignores a malformed string validUserTypes and falls back to the task-id default', async () => {
    const updateVariant = vi.fn();
    // teacher-survey defaults to teacher; a string must not be read as student.
    const assessment = createAssessment({}, 'teacher-survey');
    assessment.task.validUserTypes = 'student' as unknown as RoarUserType[];

    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment,
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'teacher' }] },
    });

    wrapper.unmount();
  });

  it('round-trips multiple stored userType conditions back out with op OR', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: {
            op: 'OR',
            conditions: [
              { field: 'userType', op: 'EQUAL', value: 'student' },
              { field: 'userType', op: 'EQUAL', value: 'teacher' },
            ],
          },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: {
        op: 'OR',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'userType', op: 'EQUAL', value: 'teacher' },
        ],
      },
    });

    wrapper.unmount();
  });

  it('ORs multiple userType conditions in the optional group too', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          optional: {
            op: 'OR',
            conditions: [
              { field: 'userType', op: 'EQUAL', value: 'student' },
              { field: 'userType', op: 'EQUAL', value: 'parent' },
            ],
          },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      // The dialog always seeds the assigned default (student for a generic task).
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: {
        op: 'OR',
        conditions: [
          { field: 'userType', op: 'EQUAL', value: 'student' },
          { field: 'userType', op: 'EQUAL', value: 'parent' },
        ],
      },
    });

    wrapper.unmount();
  });
});

describe('age condition rows', () => {
  it('keeps a stored age row editable', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment(
          { assigned: { op: 'AND', conditions: [{ field: 'age', op: 'GREATER_THAN', value: '5' }] } },
          'test-task',
          ['student'],
        ),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    expect(wrapper.findAllComponents(PvSelect)).toHaveLength(1);
    expect(wrapper.findAllComponents(PvInputNumber)).toHaveLength(2);
    expect(wrapper.text()).toContain('Age is');

    wrapper.unmount();
  });

  it('offers the four age comparisons on a new row', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}, 'test-task', ['student']),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);

    const addButton = wrapper.findAll('button').find((button) => button.text().includes('Add Condition'));
    expect(addButton).toBeTruthy();
    await addButton?.trigger('click');
    await nextTick();

    expect(wrapper.text()).toContain('Age is');
    const operatorValues = (
      nthComponent(wrapper.findAllComponents(PvSelect), 0).props('options') as Array<{ value: string }>
    ).map((option) => option.value);
    expect(operatorValues).toEqual(['LESS_THAN', 'GREATER_THAN', 'LESS_THAN_OR_EQUAL', 'GREATER_THAN_OR_EQUAL']);

    wrapper.unmount();
  });
});

describe('empty field validation', () => {
  it('blocks saving and reports when an assigned condition has empty fields', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    // Add a blank assigned condition, then attempt to save without filling it in.
    await wrapper.find('[data-cy="button-assigned-condition"]').trigger('click');
    await nextTick();
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Missing fields in Assigned Conditions');

    wrapper.unmount();
  });

  it('blocks saving and reports when an optional condition has empty fields', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-optional-condition"]').trigger('click');
    await nextTick();
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Missing fields in Optional Conditions');

    wrapper.unmount();
  });
});

describe('optional-for-all toggle', () => {
  it('keeps optional-for-all when the dialog is saved without optional rows', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({ optional: true }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    expect(wrapper.text()).toContain('Task is optional for all users. To use conditions, toggle this off');
    expect(wrapper.find('[data-cy="switch-optional-for-everyone"]').exists()).toBe(true);
    expect(wrapper.find('[data-cy="button-optional-condition"]').exists()).toBe(false);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: true,
    });

    wrapper.unmount();
  });

  it('clears a saved age when the assignment conditions are removed and the dialog opens again', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          assigned: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'GREATER_THAN', value: 60 }] },
        }),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [],
        assignmentLevel: true,
      },
    });

    await openDialog(wrapper);
    expect(wrapper.text()).toContain('Age is');

    await wrapper.setProps({
      assessment: createAssessment({}),
    });
    await openDialog(wrapper);

    expect(wrapper.text()).not.toContain('Age is');
    wrapper.unmount();
  });

  it('drops leftover optional rows when reopened as optional for all', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          optional: { op: 'AND', conditions: [{ field: 'ageMonths', op: 'EQUAL', value: 66 }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    expect(ageInputValues(wrapper)).toEqual([5, 6]);

    await wrapper.setProps({
      assessment: createAssessment({ optional: true }),
    });
    await openDialog(wrapper);

    expect(wrapper.find('[data-cy="button-optional-condition"]').exists()).toBe(false);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: true,
    });

    wrapper.unmount();
  });

  it('shows Add Condition after optional-for-all is toggled off', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({ optional: true }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    wrapper.findComponent(PvToggleSwitch).vm.$emit('update:modelValue', false);
    await nextTick();

    expect(wrapper.find('[data-cy="button-optional-condition"]').exists()).toBe(true);

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
    });

    wrapper.unmount();
  });

  it('saves optional age conditions from the dialog', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          optional: { op: 'AND', conditions: [{ field: 'age', op: 'EQUAL', value: '5' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: {
        op: 'AND',
        conditions: [
          { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: 60 },
          { field: 'ageMonths', op: 'LESS_THAN', value: 72 },
        ],
      },
    });

    wrapper.unmount();
  });

  it('discards optional age conditions when optional-for-all is turned on', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({
          optional: { op: 'AND', conditions: [{ field: 'age', op: 'EQUAL', value: '5' }] },
        }),
        updateVariant,
        preExistingAssessmentInfo: [],
      },
    });

    await openDialog(wrapper);
    expect(ageInputValues(wrapper)).toEqual([5, 0, 6, 0]);

    wrapper.findComponent(PvToggleSwitch).vm.$emit('update:modelValue', true);
    await nextTick();

    expect(ageInputValues(wrapper)).toEqual([]);
    expect(wrapper.find('[data-cy="button-optional-condition"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Task is optional for all users. To use conditions, toggle this off');

    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: true,
    });

    wrapper.unmount();
  });
});

describe('preExistingAssessmentInfo fallback', () => {
  it('reads assigned conditions from preExistingAssessmentInfo when the variant has none', async () => {
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}),
        updateVariant: vi.fn(),
        preExistingAssessmentInfo: [
          {
            taskId: 'test-task',
            conditions: { assigned: { op: 'AND', conditions: [{ field: 'age', op: 'GREATER_THAN', value: '7' }] } },
          },
        ],
      },
    });

    await openDialog(wrapper);

    expect(wrapper.text()).toContain('Age is');
    expect(selectLabels(wrapper)).toContain('Greater Than or Equal');
    expect(ageInputValues(wrapper)).toEqual([8, 0]);

    wrapper.unmount();
  });

  it('reads optional conditions from preExistingAssessmentInfo when the variant has none', async () => {
    const updateVariant = vi.fn();
    const wrapper = mount(EditVariantDialog, {
      ...mountOptions,
      props: {
        assessment: createAssessment({}),
        updateVariant,
        preExistingAssessmentInfo: [
          {
            taskId: 'test-task',
            conditions: { optional: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'parent' }] } },
          },
        ],
      },
    });

    await openDialog(wrapper);
    await wrapper.find('[data-cy="button-save-conditions"]').trigger('click');
    await nextTick();

    expect(updateVariant).toHaveBeenCalledWith('test-variant-1', {
      assigned: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'student' }] },
      optional: { op: 'AND', conditions: [{ field: 'userType', op: 'EQUAL', value: 'parent' }] },
    });

    wrapper.unmount();
  });
});
