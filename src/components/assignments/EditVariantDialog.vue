<template>
  <PvButton
    v-if="showTrigger"
    class="surface-hover border-1 border-300 border-circle hover:bg-primary p-0 m-2"
    data-cy="button-edit-variant"
    @click="open"
  >
    <i class="pi pi-pencil text-primary hover:text-white-alpha-90 p-2" style="font-size: 1rem"></i>
  </PvButton>

  <PvDialog
    v-model:visible="isVisible"
    :draggable="false"
    modal
    :header="assignmentLevel ? 'Edit Assignment Conditions' : 'Edit Age Conditions'"
    :close-on-escape="false"
    :style="{ width: '65vw' }"
    :breakpoints="{ '1199px': '85vw', '575px': '95vw' }"
  >
    <p v-if="assignmentLevel" class="text-sm text-gray-600 mt-0 mb-3">
      These conditions apply to every selected task.
    </p>
    <div v-else class="flex w-full align-items-center justify-content-around">
      <div class="flex flex-column w-full my-3 gap-2">
        <div>
          <div class="text-sm font-light uppercase text-gray-400">Task Name</div>
          <div class="text-3xl font-bold">
            {{ assessment.task.name }}
          </div>
        </div>
        <div v-if="variantDisplayName" class="text-xl">
          {{ variantDisplayName }}
        </div>
      </div>
      <div class="flex w-6 justify-content-end">
        <img :src="assessment.task.image" class="w-5" />
      </div>
    </div>
    <div class="flex flex-column w-full my-2 gap-2">
      <div class="card p-fluid bg-gray-100 p-3">
        <div class="text-lg font-normal text-gray-500 mb-1">Assignment</div>
        <p class="text-sm text-gray-600 mt-0 mb-3">
          By default, all users in assigned groups are given each task. Use "Add Condition" to assign the task only to
          users in certain age ranges.
        </p>
        <template v-for="(condition, index) in assignedConditions" :key="index">
          <div v-if="condition.field !== 'userType'" class="flex gap-2 align-items-center params-container mb-2">
            <span class="font-semibold white-space-nowrap">Age is</span>
            <PvSelect
              :model-value="condition.op"
              :options="computedConditionOptions(condition.field, condition.op)"
              @update:model-value="(op) => setConditionOp(condition, op)"
              optionLabel="label"
              optionValue="value"
              class="w-16rem"
              placeholder="Condition"
              inputId="Condition"
            />
            <div class="flex gap-2">
              <PvInputNumber
                :model-value="ageParts(condition).years"
                :min="0"
                :step="1"
                :max-fraction-digits="0"
                :use-grouping="false"
                placeholder="Years"
                class="age-amount"
                data-cy="input-age-years"
                @update:model-value="(years) => setAgeYears(condition, years)"
              />
              <PvInputNumber
                :model-value="ageParts(condition).months"
                :min="0"
                :max="11"
                :step="1"
                :max-fraction-digits="0"
                :use-grouping="false"
                placeholder="Months"
                class="age-amount"
                data-cy="input-age-months"
                @update:model-value="(months) => setAgeMonths(condition, months)"
              />
            </div>
            <PvButton
              icon="pi pi-trash"
              text
              aria-label="Remove condition"
              class="bg-primary text-white border-round border-none hover:bg-red-900 flex-shrink-0"
              @click="removeCondition(assignedConditions, index)"
            />
          </div>
        </template>

        <div class="flex flex-row-reverse justify-content-between align-items-center">
          <div class="mt-2 flex">
            <PvButton
              label="Add Condition"
              icon="pi pi-plus mr-2"
              class="bg-primary text-white border-none border-round p-2 hover:bg-red-900"
              data-cy="button-assigned-condition"
              @click="addAssignedCondition"
            />
          </div>
        </div>
      </div>
      <!-- OPTIONAL CONDITIONS -->
      <div>
        <div class="mt-2 flex flex-column gap-2">
          <div class="card p-fluid bg-gray-100 p-3">
            <div class="text-lg font-normal text-gray-500 mb-1">Optionality</div>
            <p class="text-sm text-gray-600 mt-0 mb-3">
              By default, if presentation is sequential, a task is not optional. Add conditions here to allow users that
              meet these conditions to skip the task in sequential presentation. To make the task optional for all
              users, turn on Optional for all.
            </p>
            <div class="optional-for-all flex align-items-center gap-2 mb-2">
              <span class="text-sm text-gray-600">Optional for all</span>
              <PvToggleSwitch
                :model-value="isOptionalForAll"
                data-cy="switch-optional-for-everyone"
                @update:model-value="setOptionalForAll"
              />
            </div>
            <p v-if="isOptionalForAll" class="text-sm text-gray-600 m-0">
              Task is optional for all users. To use conditions, toggle this off
            </p>
            <template v-if="!isOptionalForAll">
              <template v-for="(condition, index) in optionalConditions" :key="index">
                <div v-if="condition.field !== 'userType'" class="flex gap-2 align-items-center params-container mb-2">
                  <span class="font-semibold white-space-nowrap">Age is</span>
                  <PvSelect
                    :model-value="condition.op"
                    :options="computedConditionOptions(condition.field, condition.op)"
                    @update:model-value="(op) => setConditionOp(condition, op)"
                    optionLabel="label"
                    optionValue="value"
                    class="w-16rem"
                    placeholder="Condition"
                    inputId="Condition"
                  />
                  <div class="flex gap-2">
                    <PvInputNumber
                      :model-value="ageParts(condition).years"
                      :min="0"
                      :step="1"
                      :max-fraction-digits="0"
                      :use-grouping="false"
                      placeholder="Years"
                      class="age-amount"
                      data-cy="input-age-years"
                      @update:model-value="(years) => setAgeYears(condition, years)"
                    />
                    <PvInputNumber
                      :model-value="ageParts(condition).months"
                      :min="0"
                      :max="11"
                      :step="1"
                      :max-fraction-digits="0"
                      :use-grouping="false"
                      placeholder="Months"
                      class="age-amount"
                      data-cy="input-age-months"
                      @update:model-value="(months) => setAgeMonths(condition, months)"
                    />
                  </div>
                  <PvButton
                    icon="pi pi-trash"
                    text
                    aria-label="Remove condition"
                    class="bg-primary text-white border-round border-none hover:bg-red-900 flex-shrink-0"
                    @click="removeCondition(optionalConditions, index)"
                  />
                </div>
              </template>
            </template>

            <div v-if="!isOptionalForAll" class="flex flex-row-reverse align-items-center">
              <div class="mt-2 flex gap-2">
                <PvButton
                  label="Add Condition"
                  icon="pi pi-plus mr-2"
                  class="bg-primary text-white border-none border-round p-2 hover:bg-red-900"
                  data-cy="button-optional-condition"
                  @click="addOptionalCondition"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <PvDivider />
      <div class="flex flex-column align-items-center gap-1 mx-2">
        <div v-if="errorSubmitText.length > 0" class="text-sm">
          <PvTag icon="pi pi-exclamation-triangle" severity="error" class="bg-transparent text-red-600">{{
            errorSubmitText
          }}</PvTag>
        </div>
      </div>
      <div class="flex justify-content-center gap-2">
        <PvButton
          type="button"
          class="bg-primary text-white border-none border-round p-2 hover:bg-red-900"
          label="Reset"
          text
          severity="error"
          @click="handleReset"
        ></PvButton>
        <PvButton
          type="button"
          class="bg-primary text-white border-none border-round p-2 hover:bg-red-900"
          label="Save"
          data-cy="button-save-conditions"
          @click="handleSave"
        ></PvButton>
      </div>
    </div>
  </PvDialog>
</template>

<script setup lang="ts">
import _cloneDeep from 'lodash/cloneDeep';
import _isEmpty from 'lodash/isEmpty';
import PvButton from 'primevue/button';
import PvDialog from 'primevue/dialog';
import PvDivider from 'primevue/divider';
import PvInputNumber from 'primevue/inputnumber';
import PvSelect from 'primevue/select';
import PvTag from 'primevue/tag';
import PvToggleSwitch from 'primevue/toggleswitch';
import { computed, onMounted, ref } from 'vue';
import { resolveVariantDisplayName } from '@/helpers';
import { getFallbackUserTypeForTask } from '@/helpers/userType';
import type { Condition, ConditionsStructure } from '@/types/assignmentConditions';
import type { RoarUserType } from '@/types/userType';

// +-------+
// | Types |
// +-------+
interface ConditionOption {
  label: string;
  value: string;
}

interface Task {
  id?: string;
  name: string;
  image?: string;
  validUserTypes?: RoarUserType[];
}

interface Variant {
  displayName?: string;
  name?: string;
  conditions?: ConditionsStructure;
}

interface Assessment {
  id: string;
  task: Task;
  variant?: Variant;
}

export interface PreExistingAssessmentInfo {
  taskId?: string;
  variantId?: string;
  conditions?: ConditionsStructure;
}

interface Props {
  assessment: Assessment;
  updateVariant: (id: string, conditions: ConditionsStructure) => void;
  preExistingAssessmentInfo?: PreExistingAssessmentInfo[];
  showTrigger?: boolean;
  assignmentLevel?: boolean;
}

// +-------+
// | Props |
// +-------+
const props = withDefaults(defineProps<Props>(), {
  preExistingAssessmentInfo: () => [],
  showTrigger: true,
  assignmentLevel: false,
});

// +----------------+
// | Reactive state |
// +----------------+
const isVisible = ref<boolean>(false);

function open(): void {
  getAllConditions(props.assessment.task.id ?? '');
  if (!props.assignmentLevel) seedDefaultUserTypeConditions();
  isVisible.value = true;
}

defineExpose({ open });
const assignedConditions = ref<Condition[]>([]);
const optionalConditions = ref<Condition[]>([]);
const isOptionalForAll = ref<boolean>(false);
const errorSubmitText = ref<string>('');

// +----------+
// | Computed |
// +----------+
const variantDisplayName = computed(() => resolveVariantDisplayName(props.assessment.variant ?? {}));

// +---------+
// | Methods |
// +---------+
// Age is edited as years and months.
function isAgeField(field: string): boolean {
  return field === 'age' || field === 'ageMonths';
}

type DraftAge = Condition & { years?: number | null; months?: number | null };

function ageParts(condition: Condition): { years: number | null; months: number | null } {
  const draft = condition as DraftAge;
  // A cleared box is stored on the row so the other box can stay filled.
  if ('years' in draft || 'months' in draft) {
    return { years: draft.years ?? null, months: draft.months ?? null };
  }

  if (condition.value === '') return { years: null, months: null };

  const total = Number(condition.value);
  if (!Number.isFinite(total)) return { years: null, months: null };

  if (condition.field === 'ageMonths') {
    return { years: Math.floor(total / 12), months: total % 12 };
  }

  return { years: total, months: 0 };
}

function writeAge(condition: Condition, years: number | null, months: number | null): void {
  const draft = condition as DraftAge;
  if (years === null || months === null) {
    draft.years = years;
    draft.months = months;
    condition.value = '';
    return;
  }
  delete draft.years;
  delete draft.months;
  condition.field = 'ageMonths';
  condition.value = years * 12 + months;
}

function setAgeYears(condition: Condition, years: number | null): void {
  writeAge(condition, years, ageParts(condition).months);
}

// On save a blank months box counts as 0, but years stays required: a row with
// no years is left incomplete so validation rejects it (an age of 0 is invalid).
function resolveAgeDraft(condition: Condition): void {
  const draft = condition as DraftAge;
  if (!('years' in draft || 'months' in draft)) return;
  if (draft.years === null || draft.years === undefined) return;
  writeAge(condition, draft.years, draft.months ?? 0);
}

// A leftover whole-year rule, such as age not equal to 5, is shown as 5 years
// and 0 months. Changing its comparison must keep that amount, instead of
// rewriting the year as a month boundary.
function setConditionOp(condition: Condition, op: string): void {
  if (condition.field === 'age' && op !== condition.op && condition.value !== '') {
    const years = ageParts(condition).years ?? 0;
    const months = ageParts(condition).months ?? 0;
    condition.field = 'ageMonths';
    condition.value = years * 12 + months;
  }
  condition.op = op;
}

function setAgeMonths(condition: Condition, months: number | null): void {
  writeAge(condition, ageParts(condition).years, months);
}

// Condition option builders
const AGE_COMPARISONS: ConditionOption[] = [
  { label: 'Less Than', value: 'LESS_THAN' },
  { label: 'Greater Than', value: 'GREATER_THAN' },
  { label: 'Less Than or Equal', value: 'LESS_THAN_OR_EQUAL' },
  { label: 'Greater Than or Equal', value: 'GREATER_THAN_OR_EQUAL' },
];

const computedConditionOptions = (field: string, op?: string): ConditionOption[] | undefined => {
  if (!field) return;

  if (isAgeField(field)) {
    // Equal and Not Equal are not offered for new rows. A stored row keeps its
    // current operator so the saved choice still displays.
    if (op === 'EQUAL') return [...AGE_COMPARISONS, { label: 'Equal', value: 'EQUAL' }];
    if (op === 'NOT_EQUAL') return [...AGE_COMPARISONS, { label: 'Not Equal', value: 'NOT_EQUAL' }];
    return AGE_COMPARISONS;
  } else if (field === 'userType') {
    return [
      { label: 'Equal', value: 'EQUAL' },
      { label: 'Not Equal', value: 'NOT_EQUAL' },
    ];
  }
};

const removeCondition = (conditions: Condition[], index: number): void => {
  conditions.splice(index, 1);
};

function setOptionalForAll(enabled: boolean): void {
  isOptionalForAll.value = enabled;
  if (enabled) optionalConditions.value = [];
}

const addOptionalCondition = (): void => {
  optionalConditions.value.push({ field: 'age', op: '', value: '' });
};

const addAssignedCondition = (): void => {
  assignedConditions.value.push({ field: 'age', op: '', value: '' });
};

// Loading existing conditions
function getAllConditions(taskId: string): void {
  const existingAssignedConditions = getAssignedConditions(taskId);
  const existingOptionalConditions = getOptionalConditions(taskId);

  setAssignedConditions(existingAssignedConditions);
  setOptionalConditions(existingOptionalConditions);
}

function getAssignedConditions(taskId: string): Condition[] | undefined {
  const fromVariant = props.assessment.variant?.conditions?.assigned?.conditions;
  if (fromVariant?.length) return fromVariant;

  return props.preExistingAssessmentInfo.find((assessment) => assessment.taskId === taskId)?.conditions?.assigned
    ?.conditions;
}

function getOptionalConditions(taskId: string): Condition[] {
  const variantOptional = props.assessment.variant?.conditions?.optional;

  if (variantOptional && typeof variantOptional === 'object' && 'conditions' in variantOptional) {
    isOptionalForAll.value = false;
    return variantOptional.conditions;
  }

  if (variantOptional === true) {
    isOptionalForAll.value = true;
    return [];
  }

  const task = props.preExistingAssessmentInfo.find((assessment) => assessment.taskId === taskId);
  const hasOptionalConditions = task?.conditions?.optional;

  if (hasOptionalConditions && typeof hasOptionalConditions === 'object' && 'conditions' in hasOptionalConditions) {
    isOptionalForAll.value = false;
    return hasOptionalConditions.conditions;
  }

  isOptionalForAll.value = !!task?.conditions?.optional;
  return [];
}

// A legacy year matches floor(ageMonths / 12). The next year starts at (year + 1) * 12,
// so year 5 is 60 months through 71 months. Load that as ageMonths.
function legacyAgeInMonths(condition: Condition): Condition[] {
  if (condition.field !== 'age' || condition.value === '') return [condition];

  const year = parseInt(String(condition.value), 10);
  if (Number.isNaN(year)) return [condition];

  const start = year * 12;
  const nextYear = (year + 1) * 12;
  if (condition.op === 'EQUAL') {
    return [
      { field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: start },
      { field: 'ageMonths', op: 'LESS_THAN', value: nextYear },
    ];
  }
  if (condition.op === 'GREATER_THAN_OR_EQUAL') {
    return [{ field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: start }];
  }
  if (condition.op === 'LESS_THAN') {
    return [{ field: 'ageMonths', op: 'LESS_THAN', value: start }];
  }
  if (condition.op === 'GREATER_THAN') {
    return [{ field: 'ageMonths', op: 'GREATER_THAN_OR_EQUAL', value: nextYear }];
  }
  if (condition.op === 'LESS_THAN_OR_EQUAL') {
    return [{ field: 'ageMonths', op: 'LESS_THAN', value: nextYear }];
  }
  return [condition];
}

function setAssignedConditions(existingAssignedConditions: Condition[] | undefined): void {
  if (!existingAssignedConditions) {
    if (props.assignmentLevel) assignedConditions.value = [];
    return;
  }
  assignedConditions.value = _cloneDeep(existingAssignedConditions).flatMap(legacyAgeInMonths);
}

function setOptionalConditions(existingOptionalConditions: Condition[]): void {
  optionalConditions.value = _cloneDeep(existingOptionalConditions).flatMap(legacyAgeInMonths);
}

// Seeds the default assigned userType condition(s). Prefers the task's
// validUserTypes (already backend user types; each becomes its own condition,
// OR'd together on save), falling back to the task-id default so researchers do
// not accidentally assign tasks to the wrong user type. Applied on open and on
// reset so a reset can't drop the seeded (and possibly locked) userType rows.
const seedDefaultUserTypeConditions = (): void => {
  const pushConditionIfMissing = (value: RoarUserType): void => {
    const defaultCondition = { field: 'userType', op: 'EQUAL', value };
    const hasIdenticalCondition = assignedConditions.value.some(
      (condition) =>
        condition.field === defaultCondition.field &&
        condition.op === defaultCondition.op &&
        condition.value === defaultCondition.value,
    );

    if (!hasIdenticalCondition) assignedConditions.value.push({ ...defaultCondition });
  };

  const validUserTypes = props.assessment.task?.validUserTypes;
  if (Array.isArray(validUserTypes) && validUserTypes.length) {
    validUserTypes.forEach(pushConditionIfMissing);
    return;
  }

  pushConditionIfMissing(getFallbackUserTypeForTask(props.assessment.task.id ?? ''));
};

// Reset & save
const handleReset = (): void => {
  errorSubmitText.value = '';
  assignedConditions.value = [];
  optionalConditions.value = [];

  getAllConditions(props.assessment.task.id ?? '');
  if (!props.assignmentLevel) seedDefaultUserTypeConditions();
};

function hasDuplicateUserTypeConditions(conditions: Condition[]): boolean {
  const seen = new Set<string>();

  for (const condition of conditions) {
    if (condition.field !== 'userType') continue;
    const key = `${condition.op}:${condition.value}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }

  return false;
}

function savedCondition(condition: Condition): Condition[] {
  const converted = legacyAgeInMonths(condition);
  return converted.map((rule) => {
    if (rule.field !== 'ageMonths' || rule.value === '') return rule;
    const years = ageParts(rule).years ?? 0;
    const months = ageParts(rule).months ?? 0;
    return { field: 'ageMonths', op: rule.op, value: years * 12 + months };
  });
}

function conditionsToValues(): [Condition[], Condition[]] {
  return [
    _cloneDeep(assignedConditions.value).flatMap(savedCondition),
    _cloneDeep(optionalConditions.value).flatMap(savedCondition),
  ];
}

// Multiple user-type conditions represent "any of these user types", so they are
// OR'd together. Other combinations keep the existing AND semantics.
function resolveGroupOp(conditions: Condition[]): string {
  const isMultipleUserTypes = conditions.length > 1 && conditions.every((condition) => condition.field === 'userType');
  return isMultipleUserTypes ? 'OR' : 'AND';
}

const computedConditions = (assignedConditions: Condition[], optionalConditions: Condition[]): ConditionsStructure => {
  const conditions: ConditionsStructure = {};

  if (!_isEmpty(optionalConditions)) {
    conditions.optional = { op: resolveGroupOp(optionalConditions), conditions: optionalConditions };
  }

  if (!_isEmpty(assignedConditions)) {
    conditions.assigned = { op: resolveGroupOp(assignedConditions), conditions: assignedConditions };
  }

  return conditions;
};

const handleSave = (): void => {
  let error = false;

  assignedConditions.value.forEach(resolveAgeDraft);
  optionalConditions.value.forEach(resolveAgeDraft);

  // Check if any emppty fields in Assigned Conditions
  for (const condition of assignedConditions.value) {
    for (const value of Object.values(condition)) {
      if (value === '') {
        errorSubmitText.value = 'Missing fields in Assigned Conditions';
        error = true;
      }
    }
  }

  // Check if any emppty fields in Optional Conditions
  for (const condition of optionalConditions.value) {
    for (const value of Object.values(condition)) {
      if (value === '') {
        errorSubmitText.value = 'Missing fields in Optional Conditions';
        error = true;
      }
    }
  }

  if (hasDuplicateUserTypeConditions(assignedConditions.value)) {
    errorSubmitText.value = 'Duplicate User Type conditions in Assigned Conditions';
    error = true;
  }

  if (hasDuplicateUserTypeConditions(optionalConditions.value)) {
    errorSubmitText.value = 'Duplicate User Type conditions in Optional Conditions';
    error = true;
  }

  if (!error) {
    errorSubmitText.value = '';
    const [assignedConditionsToValues, optionalConditionsToValues] = conditionsToValues();
    const conditionsCopy = computedConditions(assignedConditionsToValues, optionalConditionsToValues);

    // The card toggle owns optional-for-all. Keep it when this dialog has no optional rows.
    if (isOptionalForAll.value === true && optionalConditionsToValues.length === 0) {
      conditionsCopy.optional = true;
    }

    props.updateVariant(props.assessment.id, conditionsCopy);
    isVisible.value = false;
  }

  return;
};

// +-----------------+
// | Lifecycle hooks |
// +-----------------+
onMounted((): void => {
  getAllConditions(props.assessment.task.id ?? '');
  if (!props.assignmentLevel) seedDefaultUserTypeConditions();
});
</script>

<style scoped lang="scss">
.optional-for-all {
  --p-toggleswitch-width: 1.55rem;
  --p-toggleswitch-height: 0.9rem;
  --p-toggleswitch-handle-size: 0.65rem;
  --p-toggleswitch-gap: 0.125rem;
}

.age-amount {
  flex: 0 0 auto;
  width: 6.5rem;
}

.age-amount :deep(.p-inputnumber-input) {
  width: 100%;
  min-width: 0;
}
</style>
