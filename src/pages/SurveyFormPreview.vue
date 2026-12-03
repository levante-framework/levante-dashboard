<template>
  <div class="survey-preview">
    <header v-if="!isComplete" class="survey-preview__header">
      <h1 class="survey-preview__title">
        {{ title }}
        <i
          v-if="data"
          v-tooltip.top="versionTooltip"
          class="pi pi-info-circle survey-preview__version-info"
          tabindex="0"
          role="button"
          aria-label="Survey version information"
        />
      </h1>
    </header>

    <PvMessage v-if="isSiteForm && !isSiteSelected" severity="info" :closable="false">
      Select a site
    </PvMessage>

    <PvMessage v-else-if="isError && !data" severity="error" :closable="false">
      {{ (error as Error)?.message ?? 'Failed to load survey definition.' }}
    </PvMessage>

    <LevanteSpinner v-else-if="isLoading" fullscreen />

    <div v-else-if="data" class="survey-preview__body">
      <FormRenderer
        :key="`${formType}-${orgId}`"
        :fields="data.fullFields"
        :general-prompt="data.generalPrompt"
        :section-info="data.sectionInfo"
        :is-saving="isSaving"
        :is-complete="isComplete"
        :initial-responses="initialResponses"
        :initial-page-index="initialPageIndex"
        :save-draft="onSave"
        @submit="onSubmit"
        @close="onClose"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query';
import { storeToRefs } from 'pinia';
import PvMessage from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import FormRenderer from '@/components/FormRenderer.vue';
import LevanteSpinner from '@/components/LevanteSpinner.vue';
import { type SurveyFormType, useSurveyFormDefinitionQuery } from '@/composables/queries/useSurveyFormDefinitionQuery';
import { ORG_INFORMATION_STATUS_QUERY_KEY, SURVEY_FORM_DEFINITION_QUERY_KEY } from '@/constants/queryKeys';
import { surveyFormsRepository } from '@/firebase/repositories/SurveyFormsRepository';
import { useAuthStore } from '@/store/auth';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const queryClient = useQueryClient();
const authStore = useAuthStore();
const { currentSite, currentSiteName } = storeToRefs(authStore);

const formType = computed<SurveyFormType>(() =>
  (route.params.formType as SurveyFormType) === 'site' ? 'site' : 'school',
);

const isSiteForm = computed(() => formType.value === 'site');
const isSiteSelected = computed(() => !!currentSite.value && currentSite.value !== 'any');
const canLoad = computed(() => !isSiteForm.value || isSiteSelected.value);

const orgId = computed(() => {
  if (isSiteForm.value) return isSiteSelected.value ? (currentSite.value as string) : '';

  const value = route.query.orgId;
  return typeof value === 'string' && value.trim() ? value.trim() : 'preview';
});

const title = computed(() => {
  if (!isSiteForm.value) return 'Additional School Information';
  if (!isSiteSelected.value) return 'Site Information';
  return `Site Information: ${currentSiteName.value ?? ''}`;
});

const { data, isLoading, isError, error } = useSurveyFormDefinitionQuery(formType, orgId, canLoad);

const savedResponse = computed(() => data.value?.savedResponses?.[0]);

const initialResponses = computed(() => savedResponse.value?.responses);
const initialPageIndex = computed(() => savedResponse.value?.pageIndex);

const versionTooltip = computed(() => {
  if (!data.value) return '';
  const { formId, versionNumber, versionId, fullFields } = data.value;
  return `${formId} · version ${versionNumber} (${versionId}) · ${fullFields.length} fields`;
});

const isSaving = ref(false);
const isComplete = ref(false);
const persistedStatus = ref<'draft' | 'complete'>();

watch([formType, orgId], () => {
  isComplete.value = false;
  persistedStatus.value = undefined;
  isSaving.value = false;
});

function refreshSavedForm(savedFormType: SurveyFormType, savedOrgId: string) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: [SURVEY_FORM_DEFINITION_QUERY_KEY, savedFormType, savedOrgId],
    }),
    queryClient.invalidateQueries({
      queryKey: [ORG_INFORMATION_STATUS_QUERY_KEY],
      refetchType: 'all',
    }),
  ]).catch(() => undefined);
}

async function persist(
  responses: Record<string, unknown>,
  status: 'draft' | 'complete',
  options?: { silent?: boolean; awaitRefresh?: boolean; pageIndex?: number },
): Promise<boolean> {
  if (!data.value) return false;
  const savedFormType = formType.value;
  const savedOrgId = orgId.value;
  const savedSiteName = isSiteForm.value ? currentSiteName.value : null;
  const formVersion = data.value.versionId;
  const stillOnSavedOrg = () => formType.value === savedFormType && orgId.value === savedOrgId;
  isSaving.value = true;
  try {
    await surveyFormsRepository.saveOrgInformation({
      orgType: savedFormType,
      orgId: savedOrgId,
      formVersion,
      responses,
      status,
      ...(typeof options?.pageIndex === 'number' ? { pageIndex: options.pageIndex } : {}),
    });
    if (stillOnSavedOrg()) persistedStatus.value = status;
    const refresh = refreshSavedForm(savedFormType, savedOrgId);
    if (options?.awaitRefresh) await refresh;
    if (options?.silent) return true;
    toast.add({
      severity: 'success',
      summary: 'Saved',
      detail: savedSiteName ? `Responses saved for ${savedSiteName}.` : 'Responses saved.',
      life: 3000,
    });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save responses.';
    toast.add({
      severity: 'error',
      summary: 'Save failed',
      detail: savedSiteName ? `${message} (${savedSiteName})` : message,
      life: 5000,
    });
    return false;
  } finally {
    if (stillOnSavedOrg()) isSaving.value = false;
  }
}

function onSave(values: Record<string, unknown>, options?: { silent?: boolean; pageIndex?: number }) {
  const status =
    persistedStatus.value === 'complete' || savedResponse.value?.status === 'complete' ? 'complete' : 'draft';
  return persist(values, status, options);
}

async function onSubmit(values: Record<string, unknown>) {
  const submittedFormType = formType.value;
  const submittedOrgId = orgId.value;
  const ok = await persist(values, 'complete', { silent: true, awaitRefresh: true });
  if (ok && formType.value === submittedFormType && orgId.value === submittedOrgId) {
    isComplete.value = true;
  }
}

function onClose() {
  void router.push({ name: 'Home' });
}
</script>

<style scoped>
.survey-preview {
  max-width: 720px;
  margin: 0 auto;
  padding: 2.5rem 1.5rem 5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.survey-preview__header {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding-bottom: 0;
}

.survey-preview__title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.625rem;
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.25;
  color: var(--text-color, #111827);
}

.survey-preview__version-info {
  color: var(--text-color-secondary, #9ca3af);
  cursor: help;
  font-size: 0.85rem;
}
</style>
