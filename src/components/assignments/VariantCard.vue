<template>
  <div
    :id="hasControls ? variant.id : undefined"
    class="variant-card"
    :class="{
      'variant-card--unregistered': !variant?.variant?.registered,
    }"
  >
    <div
      v-if="!variant?.variant?.registered" class="variant-outdated-badge"
      v-tooltip.top="getTooltip('Variant is outdated', { showDelay: 0 })"
    >!</div>

    <div v-if="hasControls" class="variant-card-controls" data-wizard="task-controls">
      <PvButton
        class="variant-card-control variant-card-control--close"
        @click="handleRemove"
        ><i class="pi pi-times" style="font-size: 1rem"></i
      ></PvButton>
      <PvButton
        class="variant-card-control"
        @click="handleMoveUp"
        ><i class="pi pi-sort-up" style="font-size: 1rem"></i
      ></PvButton>
      <PvButton
        class="variant-card-control"
        @click="handleMoveDown"
        ><i class="pi pi-sort-down" style="font-size: 1rem"></i
      ></PvButton>
    </div>
    <div class="w-full my-2 flex flex-row align-items-center p-0">
      <img
        class="w-4rem shadow-2 border-round"
        :class="{ 'ml-2': !hasControls }"
        :src="variant.task.image || BACKUP_IMAGE"
        :alt="variant.task.name"
      />
      <div :class="hasControls ? 'pl-2' : 'h-auto m-0 p-0 pl-2'">
        <div class="flex align-items-center flex-row">
          <span class="font-bold mr-1">{{ variant.task.name }}</span>
          <PvButton
            v-if="hasControls || isUserSuperAdmin()"
            v-tooltip.top="getTooltip('View parameters', { showDelay: 0 })"
            class="variant-card__info-btn"
            variant="link"
            @click="toggle($event)"
          >
            <i class="pi pi-info-circle"></i>
          </PvButton>

          <i
            v-if="variant?.variant?.registered"
            v-tooltip.top="getTooltip('Variant is up-to-date', { showDelay: 0 })"
            class="pi pi-verified ml-1 variant-up-to-date"
          ></i>

          <div v-if="variant?.variant?.params?.cat" class="flex ml-2 gap-2">
            <PvTag severity="warn" rounded><div class="font-semibold text-xs">Adaptive</div></PvTag>
          </div>
        </div>
        <div :class="hasControls ? 'flex-col align-items-center gap-2' : 'w-full'">
          <p class="m-0">
            <span class="text-sm">{{ resolveVariantDisplayName(variant.variant) }}</span>
          </p>
          <p v-if="hasControls && formattedAssignedConditions" class="m-0">
            <span class="font-semibold text-sm">Assigned to: </span>
            <span class="text-sm">{{ formattedAssignedConditions }}</span>
          </p>
          <p v-if="hasControls && assignedToChildren" class="m-0 flex align-items-center">
            <span class="font-semibold text-sm">Ages: </span>
            <span class="text-sm ml-1">{{ formattedAges }}</span>
            <span
              v-tooltip.top="
                getTooltip(
                  lockAgeEdit ? 'To unlock task specific conditions, remove assignment conditions' : 'Edit ages',
                  { showDelay: 0 },
                )
              "
            >
              <PvButton
                class="variant-card__age-edit"
                :class="{ 'pointer-events-none': lockAgeEdit }"
                variant="link"
                data-cy="button-edit-variant"
                aria-label="Edit ages"
                :disabled="lockAgeEdit"
                @click="openAgeEditor"
              >
                <i class="pi pi-pencil"></i>
              </PvButton>
            </span>
          </p>
          <p v-if="hasControls && assignedToChildren" class="variant-card__optional m-0 flex align-items-center gap-1">
            <span class="font-semibold text-sm">Task Optional</span>
            <i
              class="pi pi-info-circle variant-card__optional-info"
              v-tooltip.top="getTooltip('Make users able to skip this task if assignment sets sequential task order to \'yes\'.', { showDelay: 0 })"
            />
            <span v-if="hasOptionalConditions" class="text-sm" data-cy="card-optional-custom">{{
              lockAgeEdit ? 'set by assignment' : 'Custom'
            }}</span>
            <PvToggleSwitch
              v-else
              :model-value="optionalForAll"
              data-cy="card-optional-for-all"
              @update:model-value="setOptionalForAll"
            />
          </p>
        </div>
      </div>
      <PvPopover ref="op" append-to="body" class="border-1 surface-border" style="width: 40vh">
        <div class="flex justify-content-end mt-0 mb-2">
          <PvButton
            class="p-0 surface-hover border-none border-circle -rotate-45 hover:text-100 hover:bg-primary"
            @click="visible = true"
            ><i
              v-tooltip.top="getTooltip('Click to expand')"
              class="pi pi-arrows-h border-circle p-2 text-primary hover:text-100"
            ></i
          ></PvButton>
        </div>
        <div class="flex gap-2 flex-column w-full pr-3">
          <VariantParamsTable :params="variant.variant.params" table-class="text-sm" />
        </div>
      </PvPopover>
    </div>
    <div v-if="!hasControls" class="m-auto">
      <PvButton
        class="surface-hover border-1 border-300 border-circle m-0 hover:bg-primary p-0 m-2"
        data-cy="selected-variant"
        @click="handleSelect"
        ><i class="pi pi-chevron-right text-primary hover:text-white-alpha-90 p-2" style="font-size: 1rem"></i
      ></PvButton>
    </div>
  </div>
  <EditVariantDialog
    v-if="hasControls && assignedToChildren"
    ref="ageEditor"
    :show-trigger="false"
    :assessment="variant"
    :update-variant="updateVariant"
    :pre-existing-assessment-info="preExistingAssessmentInfo"
  />
  <PvDialog v-model:visible="visible" modal header="Parameters" :style="{ width: '50rem' }">
    <div class="flex gap-2 flex-column w-full pr-3">
      <VariantParamsTable :params="variant.variant.params" table-class="text-xl" />
    </div>
  </PvDialog>
</template>

<script setup lang="ts">
import _toPairs from 'lodash/toPairs';
import PvButton from 'primevue/button';
import PvColumn from 'primevue/column';
import PvDataTable from 'primevue/datatable';
import PvDialog from 'primevue/dialog';
import PvPopover from 'primevue/popover';
import PvTag from 'primevue/tag';
import PvToggleSwitch from 'primevue/toggleswitch';
import { computed, h, ref } from 'vue';
import EditVariantDialog, { type PreExistingAssessmentInfo } from '@/components/assignments/EditVariantDialog.vue';
import { getTooltip, resolveVariantDisplayName } from '@/helpers';
import { useAuthStore } from '@/store/auth';
import type { Condition, ConditionsStructure } from '@/types/assignmentConditions';
import type { RoarUserType } from '@/types/userType';

// +-------+
// | Types |
// +-------+
interface VariantData {
  displayName?: string;
  name: string;
  params: Record<string, unknown>;
  conditions?: ConditionsStructure;
  registered?: boolean;
}

interface TaskData {
  name: string;
  image?: string;
  validUserTypes?: RoarUserType[];
}

export interface VariantObject {
  id: string;
  variant: VariantData;
  task: TaskData;
}

interface Props {
  variant: VariantObject;
  hasControls?: boolean;
  lockAgeEdit?: boolean;
  updateVariant: (id: string, conditions: ConditionsStructure) => void;
  preExistingAssessmentInfo?: PreExistingAssessmentInfo[];
}

interface Emits {
  remove: [variant: VariantObject];
  select: [variant: VariantObject];
  moveUp: [variant: VariantObject];
  moveDown: [variant: VariantObject];
}

// +-----------+
// | Constants |
// +-----------+
const PARAM_COL_STYLE = 'width: 50%; text-align: left; padding-left: 1vh; padding-top: 0.15vh; padding-bottom: 0.1vh';
const BACKUP_IMAGE = '/LEVANTE/Levante_Logo.png';

// +-----------------+
// | Props and emits |
// +-----------------+
const props = withDefaults(defineProps<Props>(), {
  hasControls: false,
  lockAgeEdit: false,
  preExistingAssessmentInfo: () => [],
});

const emit = defineEmits<Emits>();

// +------------------------+
// | Composables and stores |
// +------------------------+
const authStore = useAuthStore();
const { isUserSuperAdmin } = authStore;

// +----------------+
// | Reactive state |
// +----------------+
const op = ref<InstanceType<typeof PvPopover> | null>(null);
const visible = ref<boolean>(false);
const ageEditor = ref<{ open: () => void } | null>(null);

function openAgeEditor(): void {
  if (props.lockAgeEdit) return;
  ageEditor.value?.open();
}

// +----------+
// | Computed |
// +----------+
const AGE_OP_SYMBOL: Record<string, string> = {
  LESS_THAN: '<',
  GREATER_THAN: '>',
  LESS_THAN_OR_EQUAL: '≤',
  GREATER_THAN_OR_EQUAL: '≥',
  EQUAL: '=',
  NOT_EQUAL: '≠',
};

function assignedConditionList(): Condition[] {
  const conditions = props.variant.variant?.conditions?.assigned?.conditions;
  if (!conditions || !Array.isArray(conditions)) return [];
  return conditions;
}

function isChildUserType(entry: Condition): boolean {
  return entry.field === 'userType' && entry.op === 'EQUAL' && String(entry.value).toLowerCase() === 'student';
}

function formatAgeAmount(entry: Condition): string {
  const raw = String(entry.value ?? '').trim();
  if (!raw) return '';

  const numeric = Number(raw);
  if (entry.field === 'ageMonths' && Number.isFinite(numeric)) {
    const years = Math.floor(numeric / 12);
    const months = numeric % 12;
    return months === 0 ? String(years) : `${years}y ${months}m`;
  }

  return Number.isFinite(numeric) ? String(numeric) : raw;
}

function formatAgeCondition(entry: Condition): string {
  const amount = formatAgeAmount(entry);
  if (!amount) return '';
  return `${AGE_OP_SYMBOL[entry.op] ?? ''}${amount}`;
}

const assignedToChildren = computed((): boolean => assignedConditionList().some(isChildUserType));

const optionalSetting = computed(() => props.variant.variant?.conditions?.optional);

const optionalForAll = computed((): boolean => optionalSetting.value === true);

const hasOptionalConditions = computed((): boolean => {
  const optional = optionalSetting.value;
  return !!optional && optional !== true && optional.conditions.length > 0;
});

function setOptionalForAll(enabled: boolean): void {
  if (hasOptionalConditions.value) return;
  const next: ConditionsStructure = { ...(props.variant.variant?.conditions ?? {}) };
  if (enabled) next.optional = true;
  else delete next.optional;
  props.updateVariant(props.variant.id, next);
}

const formattedAges = computed((): string => {
  const labels = assignedConditionList()
    .filter((entry) => entry.field === 'age' || entry.field === 'ageMonths')
    .map(formatAgeCondition)
    .filter((label) => label !== '');

  return labels.length > 0 ? labels.join(', ') : 'All';
});

const formattedAssignedConditions = computed((): string => {
  const conditions = assignedConditionList();
  if (conditions.length === 0) return '';

  const processedStrings = conditions
    .filter((entry) => entry.field !== 'age' && entry.field !== 'ageMonths')
    .map((entry) => {
      const valueStr = String(entry.value ?? '');
      if (!valueStr) return '';

      let displayValue = valueStr;
      if (entry.field === 'userType' && valueStr.toLowerCase() === 'student') {
        displayValue = 'child';
      }

      if (entry.field === 'userType' && valueStr.toLowerCase() === 'parent') {
        displayValue = 'caregiver';
      }

      if (entry.field === 'userType' && displayValue.toLowerCase() === 'child') {
        return entry.op === 'EQUAL' ? 'Children' : 'Not Children';
      }

      const capitalizedValue = displayValue.charAt(0).toUpperCase() + displayValue.slice(1);

      return entry.op === 'EQUAL' ? `${capitalizedValue}s` : `Not ${capitalizedValue}s`;
    })
    .filter((str) => str !== '');

  return processedStrings.length > 0 ? processedStrings.join(', ') : '';
});

// +---------+
// | Methods |
// +---------+
const handleRemove = (): void => {
  emit('remove', props.variant);
};

const handleSelect = (): void => {
  emit('select', props.variant);
};

const handleMoveUp = (): void => {
  emit('moveUp', props.variant);
};

const handleMoveDown = (): void => {
  emit('moveDown', props.variant);
};

const displayParamList = (inputObj: Record<string, unknown>): Array<{ key: string; value: unknown }> => {
  return _toPairs(inputObj).map(([key, value]) => ({ key, value }));
};

const VariantParamsTable = (tableProps: { params: Record<string, unknown>; tableClass?: string }) =>
  h(
    PvDataTable,
    {
      class: ['p-datatable-small ml-3 border-1 surface-border', tableProps.tableClass],
      headerStyle: 'font-size: 20px;',
      value: displayParamList(tableProps.params),
      scrollable: true,
      scrollHeight: '300px',
    },
    () => [
      h(PvColumn, { field: 'key', header: 'Parameter', style: PARAM_COL_STYLE }),
      h(PvColumn, { field: 'value', header: 'Value', style: PARAM_COL_STYLE }),
    ],
  );

const toggle = (event: Event): void => {
  op.value?.toggle(event);
};
</script>

<style scoped lang="scss">
.variant-card {
  display: flex;
  gap: 0.5rem;
  flex: 1;
  margin: 0 0 0.75rem;
  border: 1px solid var(--surface-border);
  border-radius: 0.5rem;
  background: white;
  position: relative;
  z-index: 1;
  transition: all 0.2s ease-out;

  &__optional-info {
    font-size: 0.75rem;
    color: var(--text-color-secondary);
    cursor: default;
  }

  &__optional {
    --p-toggleswitch-width: 1.55rem;
    --p-toggleswitch-height: 0.9rem;
    --p-toggleswitch-handle-size: 0.65rem;
    --p-toggleswitch-gap: 0.125rem;
  }

  &__age-edit {
    width: auto;
    height: auto;
    margin-left: 0.35rem;
    padding: 0.15rem;

    .pi {
      font-size: 1rem;
      color: var(--primary-color);
    }

    &:hover .pi {
      color: var(--primary-color);
    }
  }

  &__info-btn {
    padding: 0;

    .pi {
      padding: 0 0.25rem;
      color: var(--info-blue);
    }

    &:hover {
      .pi {
        color: var(--info-blue);
      }
    }
  }

  &:hover {
    background: var(--surface-hover);
  }

  &.variant-card--unregistered {
    border: 1px solid var(--bright-yellow);

    &:hover {
      background: rgba(var(--bright-yellow-rgb), 0.08);
      border: 1px solid var(--bright-yellow);
    }
  }
}

.variant-card-controls {
  display: inline-flex;
  flex-direction: column;
  gap: 2px;
  min-width: 2rem;
  border-radius: 0.5rem 0 0 0.5rem;
  border-right: 2px solid white;
  background: white;
  overflow: hidden;

  .variant-card-control {
    display: flex;
    flex: 1;
    justify-content: center;
    align-items: center;
    margin: 0;
    padding: 0;
    background: var(--surface-c);
    border: none;
    border-radius: 0;
    color: var(--text-color-secondary);
    transition: all 0.2s ease-out;

    .pi {
      font-weight: 600 !important;
      font-size: 14px !important;
      transition: all 0.2s ease-out;
    }

    &.variant-card-control--close {
      background: rgba(var(--bright-red-rgb), 0.1);
      color: var(--bright-red);

      .pi {
        font-size: 12px !important;
      }

      &:hover {
        background: var(--bright-red);
      }
    }

    &:hover {
      background: var(--text-color);
      border: none;
      color: white;
    }
  }
}

.variant-outdated-badge {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 22px;
  height: 22px;
  background: var(--bright-yellow);
  border-radius: 100%;
  line-height: 1;
  font-weight: 600;
  color: white;
  position: absolute;
  top: 0;
  right: 0;
  transform: translateY(-51%) translateX(51%);
  z-index: 2;
  cursor: default;
}

.variant-up-to-date {
  cursor: default;
  color: var(--bright-green);
}
</style>
