<template>
  <LevanteSpinner v-if="!gameStarted" fullscreen />
  <div id="jspsych-target" class="game-target" translate="no" />
</template>
<script setup>
import _get from 'lodash/get';
import { storeToRefs } from 'pinia';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import LevanteSpinner from '@/components/LevanteSpinner.vue';
import useCompleteAssessmentMutation from '@/composables/mutations/useCompleteAssessmentMutation';
import useUserChildDataQuery from '@/composables/queries/useUserChildDataQuery';
import { assignedTaskCompleted, assignmentIncludesTask, isUnassignedTaskError } from '@/helpers/assignedTask';
import { startAssessmentWithRetry } from '@/helpers/startAssessmentWithRetry';
import { trackRunInput } from '@/helpers/trackRunInput';
import { logger } from '@/logger';
import { useAssignmentsStore } from '@/store/assignments';
import { useAuthStore } from '@/store/auth';
import packageLockJson from '../../../package-lock.json';

const props = defineProps({
  taskId: { type: String, required: true, default: 'swr' },
});

let TaskLauncher;
let checkGameStarted;

const { version } = packageLockJson.packages['node_modules/@bdelab/roar-swr'];
const router = useRouter();
const taskStarted = ref(false);
const gameStarted = ref(false);
const authStore = useAuthStore();
const assignmentsStore = useAssignmentsStore();
const { selectedAssignment } = storeToRefs(assignmentsStore);
const { roarfirekit } = storeToRefs(authStore);
const { isFirekitInit } = authStore;
const { getUserId } = authStore;

const { mutateAsync: completeAssessmentMutate } = useCompleteAssessmentMutation();

const isTaskSWRReady = ref(false);
const initialized = ref(false);
let unsubscribe;
const init = () => {
  if (unsubscribe) unsubscribe();
  initialized.value = true;
};
const handlePopState = () => {
  router.go(0);
};

unsubscribe = authStore.$subscribe(async (_mutation, state) => {
  if (state.roarfirekit.restConfig) init();
});

const { isLoading: isLoadingUserData, data: userData } = useUserChildDataQuery({
  enabled: initialized,
});

// The following code intercepts the back button and instead forces a refresh.
// We add { once: true } to prevent an infinite loop.
window.addEventListener(
  'popstate',
  () => {
    handlePopState();
  },
  { once: true },
);

onMounted(async () => {
  try {
    TaskLauncher = (await import('@bdelab/roar-swr')).default;
    isTaskSWRReady.value = true;
  } catch (error) {
    alert(
      'An error occurred while loading the task. Please refresh the page and try again. If the error persists, please submit an issue report.',
    );

    logger.error(new Error('Failed to import the game module', { cause: error }), {
      tags: { function: 'onMounted', component: 'TaskSWR' },
      taskId: props.taskId,
      userId: getUserId(),
    });
  }

  if (roarfirekit.value.restConfig) init();
});

onBeforeUnmount(() => {
  window.removeEventListener('popstate', handlePopState);
  if (checkGameStarted) clearInterval(checkGameStarted);
});

watch(
  [isTaskSWRReady, selectedAssignment, isLoadingUserData, isFirekitInit],
  async ([newIsTaskSWRReady, newSelectedAssignment, newLoadingUserData, newFirekitInitValue]) => {
    if (
      newSelectedAssignment &&
      newIsTaskSWRReady &&
      !newLoadingUserData &&
      !taskStarted.value &&
      newFirekitInitValue
    ) {
      taskStarted.value = true;
      await startTask(selectedAssignment);
    }
  },
  { immediate: true },
);

async function startTask(selectedAdmin) {
  if (!assignmentIncludesTask(selectedAdmin.value, props.taskId)) {
    logger.capture('Task not on assignment', {
      administrationId: selectedAdmin.value?.id,
      taskId: props.taskId,
    });
    assignmentsStore.setHomeRefresh();
    router.push({ name: 'Home' });
    return;
  }

  if (assignedTaskCompleted(selectedAdmin.value, props.taskId)) {
    logger.capture('Task already complete', {
      administrationId: selectedAdmin.value?.id,
      taskId: props.taskId,
    });
    assignmentsStore.setHomeRefresh();
    router.push({ name: 'Home' });
    return;
  }

  let startAssessmentSucceeded = false;

  try {
    checkGameStarted = setInterval(() => {
      // Poll for the preload trials progress bar to exist and then begin the game
      let gameLoading = document.querySelector('.jspsych-content-wrapper');
      if (gameLoading) {
        gameStarted.value = true;
        clearInterval(checkGameStarted);
        // The game has rendered (init succeeded), so record the launch.
        logger.capture('Task Launched', {
          adminId: selectedAdmin.value?.id,
          taskId: props.taskId,
        });
      }
    }, 100);

    const appKit = await startAssessmentWithRetry(() =>
      authStore.roarfirekit.startAssessment(selectedAdmin.value?.id, props.taskId, version),
    );

    startAssessmentSucceeded = true;
    trackRunInput(appKit);

    const userParams = {
      grade: '',
      birthMonth: _get(userData.value, 'birthMonth'),
      birthYear: _get(userData.value, 'birthYear'),
    };

    // Keep off gameParams — firekit.updateTaskParams writes those keys onto the variant.
    appKit.sentryDualReport = true;
    const gameParams = { ...appKit._taskInfo.variantParams };

    const roarApp = new TaskLauncher(appKit, gameParams, userParams, 'jspsych-target', false, logger);

    await roarApp.run().then(async () => {
      // Handle any post-game actions.
      await completeAssessmentMutate({
        adminId: selectedAdmin.value?.id,
        taskId: props.taskId,
      });

      // Navigate to home, but first set the refresh flag to true.
      assignmentsStore.setHomeRefresh();
      router.push({ name: 'Home' });
    });
  } catch (error) {
    if (!startAssessmentSucceeded && isUnassignedTaskError(error)) {
      logger.capture('Task not on assignment', {
        administrationId: selectedAdmin.value?.id,
        taskId: props.taskId,
      });
      assignmentsStore.setHomeRefresh();
      router.push({ name: 'Home' });
      return;
    }

    // Only unlatch when the callable never succeeded. A later failure means the
    // assessment is already started server-side, so the watcher must not relaunch it.
    if (!startAssessmentSucceeded) {
      taskStarted.value = false;
    }

    alert(
      'An error occurred while starting the task. Please refresh the page and try again. If the error persists, please submit an issue report.',
    );
    logger.error(new Error('Failed to start task', { cause: error }), {
      tags: { function: 'startTask', component: 'TaskSWR' },
      administrationId: selectedAdmin.value?.id,
      taskId: props.taskId,
      userId: getUserId(),
    });
  } finally {
    clearInterval(checkGameStarted);
  }
}
</script>
<style>
@import '@bdelab/roar-swr/lib/resources/roar-swr.css';

.game-target {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
}

.game-target:focus {
  outline: none;
}
</style>
