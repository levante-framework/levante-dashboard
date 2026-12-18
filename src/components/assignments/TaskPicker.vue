<template>
  <PvPanel data-wizard="task-picker">
    <template #header>
      <div class="flex align-items-center font-bold">
        Select Tasks <span class="required-asterisk text-red-500 ml-1">*</span>
      </div>
    </template>
    <div class="flex align-items-center gap-2 mb-3">
      <PvButton
        label="Assignment conditions"
        size="small"
        outlined
        data-cy="button-assignment-conditions"
        @click="openAssignmentConditions"
      />
      <PvButton
        v-if="assignmentConditions"
        icon="pi pi-times"
        rounded
        text
        severity="secondary"
        aria-label="Remove assignment conditions"
        data-cy="button-clear-assignment-conditions"
        @click="clearAssignmentConditions"
      />
    </div>
    <div class="w-full flex flex-column lg:flex-row gap-3">
      <div class="w-full lg:w-6">
        <PvSelect
          v-model="selectedLanguage"
          :options="languages"
          option-label="name"
          placeholder="Select language"
          showClear
          class="languages-dropdown"
          data-wizard="task-language"
        />

        <div class="flex flex-row gap-2 my-2">
          <div class="flex flex-column flex-grow-1 p-input-icon-left">
            <PvIconField class="w-full">
              <PvInputIcon class="pi pi-search" />
              <PvInputText
                v-model="searchTerm"
                class="w-full"
                placeholder="Task or Variant name. Ex. 'Stories' or 'adaptive'"
                data-cy="input-variant-name"
              />
            </PvIconField>
          </div>
          <PvButton
            v-if="searchTerm"
            class="bg-primary text-white border-none border-round pl-3 pr-3 hover:bg-red-900"
            @click="clearSearch"
          >
            <i class="pi pi-times" />
          </PvButton>
        </div>
        <div v-if="selectedLanguage || isUserSuperAdmin()">
          <div v-if="searchTerm.length > 0">
            <div v-if="isSearching">
              <span>Searching...</span>
            </div>
            <div v-else-if="!searchMatchesAll.length">
              <span>No search results for {{ searchTerm }}</span>
            </div>
            <div v-else-if="!availableSearchResults.length">
              <span>All search results are already selected.</span>
            </div>
            <PvScrollPanel v-else class="task-picker-scroll-panel task-picker-scroll-panel--fixed">
              <VueDraggableNext
                v-model="availableSearchResults"
                :reorderable-columns="true"
                :group="{ name: 'variants', pull: 'clone', put: false }"
                :sort="false"
                :move="handleCardMove"
              >
                <transition-group>
                  <div
                    v-for="element in availableSearchResults"
                    :id="element.id"
                    :key="element.id"
                    :data-task-id="getTaskId(element.task)"
                    class="cursor-grab"
                  >
                    <VariantCard :variant="element" :update-variant="updateVariant" @select="selectCard" />
                  </div>
                </transition-group>
              </VueDraggableNext>
            </PvScrollPanel>
          </div>
          <div v-else>
            <PvScrollPanel class="task-picker-scroll-panel task-picker-scroll-panel--fixed">
              <div v-if="!groupedTaskSections.length">No tasks available.</div>

              <PvAccordion v-else>
                <PvAccordionPanel v-for="section in groupedTaskSections" :key="section.label" :value="section.label">
                  <PvAccordionHeader>{{ section.label }}</PvAccordionHeader>
                  <PvAccordionContent>
                    <div class="flex flex-column gap-2">
                      <div
                        v-for="task in section.tasks"
                        :key="task.key"
                        class="task-section-group flex flex-column gap-2 border-round surface-border surface-card p-3"
                      >
                        <div class="task-section-task-name font-semibold text-base text-800">{{ task.label }}</div>
                        <div v-if="!task.variants.length" class="task-section-empty text-sm text-600">
                          No variants to show.
                        </div>
                        <VueDraggableNext
                          v-else
                          :list="task.variants"
                          :reorderable-columns="true"
                          :group="{ name: 'variants', pull: 'clone', put: false }"
                          :sort="false"
                          :move="handleCardMove"
                        >
                          <transition-group>
                            <div
                              v-for="element in task.variants"
                              :id="element.id"
                              :key="element.id"
                              :data-task-id="getTaskId(element.task)"
                              class="cursor-grab"
                            >
                              <VariantCard
                                :variant="element"
                                :update-variant="updateVariant"
                                @select="selectCard"
                              />
                            </div>
                          </transition-group>
                        </VueDraggableNext>
                      </div>
                    </div>
                  </PvAccordionContent>
                </PvAccordionPanel>
              </PvAccordion>
            </PvScrollPanel>
          </div>
        </div>
        <small v-else>Select a language to display the task list</small>
      </div>
      <div class="divider"></div>
      <div class="w-full lg:w-6" data-cy="panel-droppable-zone" data-wizard="selected-tasks">
        <div class="panel-title mb-2 text-base">
          Selected Tasks<span class="required-asterisk text-red-500 ml-1">*</span>
        </div>

        <div ref="selectedTasksScrollPanelRef" class="task-picker-scroll-panel">
          <VueDraggableNext
            v-model="selectedVariants"
            :move="handleCardMove"
            :group="{
              name: 'variants',
              pull: true,
              put: true,
              animation: 100,
            }"
            :sort="true"
            class="w-full h-full overflow-auto pt-3 pr-3"
            @add="handleCardAdd"
          >
            <transition-group>
              <div
                v-for="element in selectedVariants"
                :id="element.id"
                :key="element.id"
                :data-task-id="getTaskId(element.task)"
                class="cursor-grab"
              >
                <VariantCard
                  :variant="element"
                  has-controls
                  :lock-age-edit="assignmentConditions !== null"
                  :update-variant="updateVariant"
                  :pre-existing-assessment-info="preExistingAssessmentInfo"
                  @remove="removeCard"
                  @move-up="moveCardUp"
                  @move-down="moveCardDown"
                />
              </div>
            </transition-group>
          </VueDraggableNext>
        </div>
      </div>
    </div>

    <PvConfirmDialog group="task-picker" :draggable="false" />
    <EditVariantDialog
      ref="assignmentEditor"
      :assessment="assignmentAssessment"
      :update-variant="applyAssignmentConditions"
      :assignment-level="true"
      :show-trigger="false"
    />
  </PvPanel>
</template>

<script setup lang="ts">
import _cloneDeep from 'lodash/cloneDeep';
import _debounce from 'lodash/debounce';
import PvAccordion from 'primevue/accordion';
import PvAccordionContent from 'primevue/accordioncontent';
import PvAccordionHeader from 'primevue/accordionheader';
import PvAccordionPanel from 'primevue/accordionpanel';
import PvButton from 'primevue/button';
import PvConfirmDialog from 'primevue/confirmdialog';
import PvIconField from 'primevue/iconfield';
import PvInputIcon from 'primevue/inputicon';
import PvInputText from 'primevue/inputtext';
import PvPanel from 'primevue/panel';
import PvScrollPanel from 'primevue/scrollpanel';
import PvSelect from 'primevue/select';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, nextTick, ref, watch } from 'vue';
import { VueDraggableNext } from 'vue-draggable-next';
import {
  ageAndOptionalSnapshot,
  hasAgeOrOptional,
  sharedAgeAndOptional,
  tasksWithAgeOrOptional,
  withAssignmentConditions,
  withoutAgeAndOptional,
} from '@/components/assignments/assignmentLevelConditions';
import EditVariantDialog, { type PreExistingAssessmentInfo } from '@/components/assignments/EditVariantDialog.vue';
import VariantCard, { type VariantObject } from '@/components/assignments/VariantCard.vue';
import { resolveVariantDisplayName } from '@/helpers';
import { getFallbackUserTypeForTask } from '@/helpers/userType';
import { useAuthStore } from '@/store/auth';
import { languageOptions } from '@/translations/i18n';
import type { ConditionsStructure } from '@/types/assignmentConditions';

// +-------+
// | Types |
// +-------+
interface Props {
  allVariants: Record<string, VariantObject[]>;
  inputVariants?: VariantObject[];
  preExistingAssessmentInfo?: PreExistingAssessmentInfo[];
}

interface Emits {
  'variants-changed': [variants: VariantObject[]];
}

interface DragEvent {
  item: HTMLElement;
  from: HTMLElement;
  to: HTMLElement;
  dragged: HTMLElement;
}

interface TaskWithVariants {
  key: string;
  label: string;
  variants: VariantObject[];
  totalVariantCount: number;
}

interface TaskSection {
  label: string;
  tasks: TaskWithVariants[];
}

// +-----------+
// | Constants |
// +-----------+
const LANGUAGE_PREFIX_MATCH_TASK_IDS = new Set(['swr', 'sre', 'pa']);

const GROUPED_TASKS: Record<string, string[]> = {
  Introduction: ['Instructions'],
  'Language and Literacy': [
    'Vocabulary',
    'Sentence Understanding',
    'Language Sounds',
    'Word Reading',
    'Sentence Reading',
  ],
  'Executive Function': ['Hearts & Flowers', 'Same & Different', 'Memory'],
  Math: ['Math'],
  Reasoning: ['Pattern Matching', 'Adult Reasoning'],
  'Spatial Cognition': ['Shape Rotation'],
  'Social Cognition': ['Stories'],
  Surveys: ['Child Survey', 'Caregiver Survey', 'Teacher Survey'],
};

// +-----------------+
// | Props and emits |
// +-----------------+
const props = withDefaults(defineProps<Props>(), {
  inputVariants: () => [],
  preExistingAssessmentInfo: () => [],
});

const emit = defineEmits<Emits>();

// +------------------------+
// | Composables and stores |
// +------------------------+
const toast = useToast();
const confirm = useConfirm();
const authStore = useAuthStore();
const { isUserSuperAdmin } = authStore;

// +----------------+
// | Reactive state |
// +----------------+
const availableSearchResults = ref<VariantObject[]>([]);
const isSearching = ref(false);
const searchMatchesAll = ref<VariantObject[]>([]);
const searchTerm = ref('');
const selectedLanguage = ref<{ name: string; value: string } | null>(null);
const selectedTasksScrollPanelRef = ref<HTMLElement | null>(null);
const selectedVariants = ref<VariantObject[]>([]);
const assignmentConditions = ref<ConditionsStructure | null>(null);
const assignmentEditor = ref<{ open: () => void } | null>(null);

const assignmentAssessment = computed(() => ({
  id: 'assignment-level-conditions',
  task: { id: 'assignment-level-conditions', name: 'Assignment' },
  variant: { conditions: assignmentConditions.value ?? sharedAgeAndOptional(selectedVariants.value) ?? {} },
}));

// +----------+
// | Computed |
// +----------+
const languages = computed(() =>
  Object.entries(languageOptions).map(([key, options]) => ({
    name: options.languageTaskPicker,
    value: key,
  })),
);

const selectedVariantIdSet = computed(() => new Set(selectedVariants.value.map((v) => v.id)));

const groupedTaskSections = computed((): TaskSection[] => {
  const sectionMap = new Map<string, TaskWithVariants[]>();

  const resolveSectionLabel = (taskLabel: string, taskKey: string): string => {
    const entryByLabel = Object.entries(GROUPED_TASKS).find(([, tasks]) => tasks.includes(taskLabel));
    if (entryByLabel) return entryByLabel[0];
    const entryByKey = Object.entries(GROUPED_TASKS).find(([, tasks]) => tasks.includes(taskKey));
    return entryByKey ? entryByKey[0] : 'Other';
  };

  Object.entries(props.allVariants).forEach(([taskKey, variants]) => {
    const allVariants = variants ?? [];
    const namedVariants = allVariants.filter((variant) =>
      resolveVariantDisplayName(variant.variant),
    ) as VariantObject[];
    const filteredVariants = variantsByLanguage(namedVariants);
    const orderedVariants = filteredVariants.slice().sort((variantA, variantB) => {
      const variantNameA = resolveVariantDisplayName(variantA?.variant ?? {});
      const variantNameB = resolveVariantDisplayName(variantB?.variant ?? {});
      return variantNameA.localeCompare(variantNameB, undefined, { sensitivity: 'base' });
    });
    const visibleVariants = orderedVariants.filter((variant) => !selectedVariantIdSet.value.has(variant.id));
    const taskLabel = allVariants?.[0]?.task?.name || filteredVariants?.[0]?.task?.name || taskKey;
    const sectionLabel = resolveSectionLabel(taskLabel, taskKey);

    if (!sectionMap.has(sectionLabel)) {
      sectionMap.set(sectionLabel, []);
    }

    sectionMap.get(sectionLabel)?.push({
      key: taskKey,
      label: taskLabel,
      variants: visibleVariants,
      totalVariantCount: allVariants.length,
    });
  });

  const sections: TaskSection[] = [];

  Object.keys(GROUPED_TASKS).forEach((label) => {
    const tasks = sectionMap.get(label);
    if (!tasks?.length) return;

    const orderedTasks = tasks.sort((taskA, taskB) => {
      const desiredOrder = GROUPED_TASKS[label as keyof typeof GROUPED_TASKS] ?? [];
      const indexA = desiredOrder.indexOf(taskA.label);
      const indexB = desiredOrder.indexOf(taskB.label);
      if (indexA !== indexB) {
        const safeIndexA = indexA === -1 ? Number.MAX_SAFE_INTEGER : indexA;
        const safeIndexB = indexB === -1 ? Number.MAX_SAFE_INTEGER : indexB;
        return safeIndexA - safeIndexB;
      }
      return taskA.label.localeCompare(taskB.label);
    });

    sections.push({ label, tasks: orderedTasks });
    sectionMap.delete(label);
  });

  const remainingSections = Array.from(sectionMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  remainingSections.forEach(([label, tasks]) => {
    const sortedTasks = tasks.sort((a, b) => a.label.localeCompare(b.label));
    sections.push({ label, tasks: sortedTasks });
  });

  return sections;
});

// +---------+
// | Methods |
// +---------+
// Task id and language helpers
const getTaskId = (task: VariantObject['task']): string => (task as unknown as { id: string }).id;

function getLanguagePrefix(locale: string): string {
  return locale.split('-')[0] ?? locale.slice(0, 2);
}

// @TODO: Remove the following function after normalizing the variant docs
const formatVariantLanguage = (variantLanguage: string): string => {
  if (!variantLanguage) return '';

  if (variantLanguage === 'en') return 'en-us';
  if (variantLanguage === 'es') return 'es-co';
  if (variantLanguage === 'de') return 'de-de';

  return variantLanguage?.toLowerCase();
};

const variantsByLanguage = (variants: VariantObject[] = []): VariantObject[] => {
  if (!selectedLanguage.value) return variants;

  const selectedLang = selectedLanguage.value.value.toLowerCase();

  return variants.filter((variant) => {
    const variantLanguage = String(variant.variant?.params?.language ?? '').toLowerCase();
    if (!variantLanguage) return false;
    if (variantLanguage === 'all languages') return true;

    const formattedVariantLanguage = formatVariantLanguage(variantLanguage);
    const taskId = getTaskId(variant.task).toLowerCase();

    if (LANGUAGE_PREFIX_MATCH_TASK_IDS.has(taskId)) {
      return getLanguagePrefix(selectedLang) === getLanguagePrefix(formattedVariantLanguage);
    }

    const exactLangMatch = formattedVariantLanguage === selectedLang;
    const langPrefixMatch = selectedLang.includes(formattedVariantLanguage);

    return exactLangMatch || langPrefixMatch;
  });
};

const compareVariantNames = (variantA: VariantObject, variantB: VariantObject): number => {
  const variantNameA = resolveVariantDisplayName(variantA?.variant ?? {});
  const variantNameB = resolveVariantDisplayName(variantB?.variant ?? {});
  return variantNameA.localeCompare(variantNameB, undefined, { sensitivity: 'base' });
};

// Search
const rebuildAvailableSearchResults = (): void => {
  availableSearchResults.value = searchMatchesAll.value.filter(
    (variant) => !selectedVariantIdSet.value.has(variant.id),
  );
};

const searchCards = (term: string): void => {
  isSearching.value = true;
  const nextResults: VariantObject[] = [];
  const normalizedTerm = term.toLowerCase();

  Object.values(props.allVariants).forEach((variants) => {
    const variantList = variants ?? [];
    const matchingVariants = variantList.filter(({ task, variant }) => {
      const taskName = (task?.name ?? '').toLowerCase();
      const displayName = resolveVariantDisplayName(variant ?? {}).toLowerCase();
      const internalName = (variant?.name ?? '').toLowerCase();
      return (
        taskName.includes(normalizedTerm) ||
        displayName.includes(normalizedTerm) ||
        internalName.includes(normalizedTerm)
      );
    });

    const filteredVariants = variantsByLanguage(matchingVariants as VariantObject[]);
    const orderedVariants = filteredVariants.slice().sort(compareVariantNames);
    nextResults.push(...orderedVariants);
  });

  searchMatchesAll.value = nextResults;
  rebuildAvailableSearchResults();
  isSearching.value = false;
};

const clearSearch = (): void => {
  searchTerm.value = '';
  searchMatchesAll.value = [];
  availableSearchResults.value = [];
};

const debounceSearch = _debounce(searchCards, 250);

// Toast
const debounceToast = _debounce(
  () => {
    toast.add({
      severity: 'error',
      summary: 'Duplicate',
      detail: 'That variant is already selected.',
      life: 3000,
    });
  },
  3000,
  { leading: true },
);

// Variant selection and mutation
const updateVariant = (variantId: string, conditions: VariantObject['variant']['conditions']): void => {
  selectedVariants.value = selectedVariants.value.map((variant) =>
    variant.id === variantId ? { ...variant, variant: { ...variant.variant, conditions } } : variant,
  );
};
const handleCardMove = (card: DragEvent): boolean => {
  const cardVariantId = card.dragged.id;
  const index = selectedVariants.value.findIndex((element) => element.id === cardVariantId);
  if (index !== -1 && card.from !== card.to) {
    debounceToast();
    return false;
  }
  return true;
};

const removeCard = (variant: VariantObject): void => {
  const isVariantRegistered = variant?.variant?.registered;

  if (isVariantRegistered) {
    selectedVariants.value = selectedVariants.value.filter((selectedVariant) => selectedVariant.id !== variant.id);
    return;
  }

  confirm.require({
    group: 'task-picker',
    header: 'Remove deregistered task?',
    message: "This task has been deregistered and you won't be able to add it back again.",
    acceptLabel: 'Remove',
    rejectLabel: 'Keep',
    rejectProps: {
      label: 'Keep',
      severity: 'secondary',
      outlined: true,
    },
    accept: () => {
      selectedVariants.value = selectedVariants.value.filter((selectedVariant) => selectedVariant.id !== variant.id);
    },
  });
};

const placeSelectedVariant = (variant: VariantObject): VariantObject => {
  const withUserType = addUserDefaultCondition(variant);
  if (!assignmentConditions.value) return withUserType;
  return withAssignmentConditions(withUserType, assignmentConditions.value);
};

const openAssignmentConditions = (): void => {
  const taskNames =
    assignmentConditions.value || sharedAgeAndOptional(selectedVariants.value)
      ? []
      : tasksWithAgeOrOptional(selectedVariants.value);
  if (taskNames.length === 0) {
    assignmentEditor.value?.open();
    return;
  }

  confirm.require({
    group: 'task-picker',
    header: 'Replace task conditions?',
    message: assignmentConditionWarning(taskNames),
    acceptLabel: 'Continue',
    rejectLabel: 'Cancel',
    rejectProps: {
      label: 'Cancel',
      severity: 'secondary',
      outlined: true,
    },
    accept: () => {
      assignmentEditor.value?.open();
    },
  });
};

const assignmentConditionWarning = (taskNames: string[]): string =>
  [
    `You have task specific conditions set for ${taskNames.join(', ')} in this assignment.`,
    'Setting assignment-level conditions will remove these task-specific conditions,',
    'and replace them with whatever you set at the assignment level. Do you wish to continue?',
  ].join(' ');

const applyAssignmentConditions = (_variantId: string, conditions: ConditionsStructure): void => {
  const snapshot = ageAndOptionalSnapshot(conditions);
  if (!hasAgeOrOptional(snapshot)) {
    clearAssignmentConditions();
    return;
  }

  assignmentConditions.value = snapshot;
  selectedVariants.value = selectedVariants.value.map((variant) => withAssignmentConditions(variant, snapshot));
};

const clearAssignmentConditions = (): void => {
  assignmentConditions.value = null;
  selectedVariants.value = selectedVariants.value.map((variant) => withoutAgeAndOptional(variant));
};

const addUserDefaultCondition = (variant: VariantObject): VariantObject => {
  const defaultedVariant = _cloneDeep(variant);
  const conditions: Record<string, unknown> = {};

  // Prefer the task's validUserTypes field when present (values are already
  // backend user types). De-duplicate defensively against malformed data, then
  // OR multiple valid user types together.
  const validUserTypes = variant.task.validUserTypes;
  if (Array.isArray(validUserTypes) && validUserTypes.length) {
    const uniqueUserTypes = [...new Set(validUserTypes)];
    conditions.assigned = {
      op: uniqueUserTypes.length > 1 ? 'OR' : 'AND',
      conditions: uniqueUserTypes.map((userType) => ({ field: 'userType', op: 'EQUAL', value: userType })),
    };
    defaultedVariant.variant.conditions = conditions as VariantObject['variant']['conditions'];
    return defaultedVariant;
  }

  // Fallback for tasks that have not been backfilled with validUserTypes.
  conditions.assigned = {
    op: 'AND',
    conditions: [{ field: 'userType', op: 'EQUAL', value: getFallbackUserTypeForTask(getTaskId(variant.task)) }],
  };

  defaultedVariant.variant.conditions = conditions as VariantObject['variant']['conditions'];
  return defaultedVariant;
};

const replaceDeregisteredVariant = (existingIndex: number, variant: VariantObject): void => {
  confirm.require({
    group: 'task-picker',
    header: 'Replace deregistered task?',
    message: 'A deregistered variant of this task is already selected. Replace it with the registered variant?',
    acceptLabel: 'Replace',
    rejectLabel: 'Keep',
    rejectProps: {
      label: 'Keep',
      severity: 'secondary',
      outlined: true,
    },
    accept: () => {
      selectedVariants.value.splice(existingIndex, 1, placeSelectedVariant(variant));
    },
  });
};

const tryReplaceOrWarnDuplicateTask = (existingIndex: number, incomingVariant: VariantObject): void => {
  const existingVariant = selectedVariants.value[existingIndex];
  const isIncomingRegistered = Boolean(incomingVariant?.variant?.registered);
  const isExistingDeregistered = !existingVariant?.variant?.registered;

  if (isIncomingRegistered && isExistingDeregistered) {
    replaceDeregisteredVariant(existingIndex, incomingVariant);
    return;
  }

  toast.add({
    severity: 'warn',
    summary: 'Task Selected',
    detail: 'There is a task with that Task ID already selected.',
    life: 3000,
  });
};

const handleCardAdd = (card: DragEvent): void => {
  const droppedTaskId = card.item.dataset.taskId;
  if (!droppedTaskId) return;

  const droppedIndex = selectedVariants.value.findIndex((variant) => variant.id === card.item.id);
  if (droppedIndex === -1) return;

  const existingIndex = selectedVariants.value.findIndex(
    (variant, index) => index !== droppedIndex && getTaskId(variant.task) === droppedTaskId,
  );
  if (existingIndex === -1) {
    // The drag library inserts the raw variant as-is. Seed its default userType
    // conditions like selectCard does, otherwise a drop-then-submit (without opening
    // the edit dialog) persists the assessment with no assigned userType and the task
    // is given to every user in the group.
    const newVariant = selectedVariants.value[droppedIndex];
    if (newVariant) selectedVariants.value.splice(droppedIndex, 1, placeSelectedVariant(newVariant));
    return;
  }

  const droppedVariant = selectedVariants.value[droppedIndex];
  selectedVariants.value.splice(droppedIndex, 1);

  const adjustedExistingIndex = existingIndex > droppedIndex ? existingIndex - 1 : existingIndex;
  if (!droppedVariant) return;

  tryReplaceOrWarnDuplicateTask(adjustedExistingIndex, droppedVariant);
};

const selectCard = (variant: VariantObject): void => {
  const index = selectedVariants.value.findIndex((element) => element.id === variant.id);

  if (index !== -1) {
    debounceToast();
    return;
  }

  const taskId = getTaskId(variant.task);
  const existingIndex = selectedVariants.value.findIndex(
    (selectedVariant) => getTaskId(selectedVariant.task) === taskId,
  );

  if (existingIndex === -1) {
    selectedVariants.value.push(placeSelectedVariant(variant));
    return;
  }

  tryReplaceOrWarnDuplicateTask(existingIndex, variant);
};

const moveCardUp = (variant: VariantObject): void => {
  const index = selectedVariants.value.findIndex((currentVariant) => currentVariant.id === variant.id);
  if (index <= 0) return;
  const item = selectedVariants.value[index];
  if (!item) return;
  selectedVariants.value.splice(index, 1);
  selectedVariants.value.splice(index - 1, 0, item);
};

const moveCardDown = (variant: VariantObject): void => {
  const index = selectedVariants.value.findIndex((currentVariant) => currentVariant.id === variant.id);
  if (index === -1 || index >= selectedVariants.value.length - 1) return;
  const item = selectedVariants.value[index];
  if (!item) return;
  selectedVariants.value.splice(index, 1);
  selectedVariants.value.splice(index + 1, 0, item);
};

// +----------+
// | Watchers |
// +----------+
watch(
  () => props.inputVariants,
  (newVariants) => {
    if (!newVariants) return;
    if (newVariants.length === 0) assignmentConditions.value = null;
    selectedVariants.value = _cloneDeep(newVariants).map((variant) => {
      const preExistingInfo = props.preExistingAssessmentInfo.find((info) => info?.variantId === variant?.id);
      if (!preExistingInfo) return variant;
      return {
        ...variant,
        variant: {
          ...variant?.variant,
          conditions: preExistingInfo.conditions,
        },
      };
    }) as VariantObject[];
  },
  { deep: true, immediate: true },
);

watch(
  () => selectedVariants.value.length,
  async () => {
    await nextTick();
    const panel = selectedTasksScrollPanelRef.value;
    if (!panel) return;
    panel.scrollTop = panel.scrollHeight;
  },
);

watch(
  () => selectedLanguage.value,
  () => {
    if (searchTerm.value.trim().length) {
      searchCards(searchTerm.value);
    }
  },
);

watch(searchTerm, (term: string) => {
  if (term.length > 0) {
    isSearching.value = true;
    debounceSearch(term);
  } else {
    searchMatchesAll.value = [];
    availableSearchResults.value = [];
    isSearching.value = false;
  }
});

watch(
  selectedVariants,
  (newSelectedVariants) => {
    emit('variants-changed', newSelectedVariants);
    if (searchMatchesAll.value.length) {
      rebuildAvailableSearchResults();
    }
  },
  { deep: true, immediate: true },
);
</script>

<style lang="scss">
.task-section-group {
  border: 1px solid var(--surface-d);
  background-color: var(--surface-card);
}
.task-section-empty {
  font-style: italic;
}
.divider {
  // TODO: Figure out how to reference SCSS variable $lg, rather than 992px
  @media screen and (min-width: 992px) {
    min-height: 100%;
    max-width: 0;
    border-left: 1px solid var(--surface-d);
  }
  // TODO: Figure out how to reference SCSS variable $lg, rather than 992px
  @media screen and (max-width: 992px) {
    min-width: 100%;
    max-height: 0;
    border-bottom: 1px solid var(--surface-d);
  }
}
.panel-title {
  font-size: x-large;
  font-weight: bold;
}
.task-picker-scroll-panel {
  max-height: 32rem;
  overflow-y: auto;

  .p-scrollpanel-bar {
    opacity: 1;
  }
}
.task-picker-scroll-panel--fixed {
  height: 32rem;
  width: 100%;
}
.languages-dropdown {
  width: auto;
  min-width: 50%;
}
.cursor-grab {
  cursor: grab;
}
</style>
