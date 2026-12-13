<template>
  <div class="demo-task" translate="no">
    <div v-if="phase === 'loading' || phase === 'missing' || phase === 'error' || phase === 'finished'" class="demo-task__status">
      <p v-if="phase === 'loading'">Loading</p>
      <p v-else-if="phase === 'missing'">This demo is not available.</p>
      <p v-else-if="phase === 'error'">This demo could not be opened.</p>
      <p v-else>This demo is finished.</p>
    </div>

    <div v-else-if="phase === 'menu'" class="demo-cards">
      <p v-if="tiles.length === 0">No registered versions of this task.</p>
      <button v-for="tile in tiles" :key="tile.id" type="button" class="demo-card" @click="launch(tile.variant)">
        <div class="demo-card__thumbnail" :style="{ backgroundImage: `url(${tile.image})` }" />
        <div class="demo-card__content">
          <p class="demo-card__name">{{ tile.name }}</p>
          <p class="demo-card__description">{{ tile.description }}</p>
          <p class="demo-card__language">{{ tile.languageName }}</p>
          <p v-if="tile.showVariantName" class="demo-card__variant">{{ tile.variantName }}</p>
        </div>
      </button>
    </div>

    <div v-show="phase === 'running'" id="jspsych-target" class="game-target" />
  </div>
</template>

<script setup lang="ts">
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import levanteFirebaseConfig from '@/config/firebaseLevante';
import { FirebaseService } from '@/firebase/Service';
import { resolveVariantDisplayName } from '@/helpers';
import {
  buildDemoGameParams,
  type DemoQuery,
  type DemoVariant,
  isExcludedDemoTask,
  normalizeDemoLanguage,
  selectDemoVariants,
} from '@/helpers/demoTask';
import { logger } from '@/logger';
import { i18n, languageOptions, loadTranslations } from '@/translations/i18n';
import firebaseJSON from '../../../firebase.json';

interface JsPsychDisplay {
  opts?: {
    display_element?: Element | string;
  };
}

interface RegisteredVariant extends DemoVariant {
  name: string;
}

interface DemoTile {
  id: string;
  name: string;
  description: string;
  languageName: string;
  variantName: string;
  showVariantName: boolean;
  image: string;
  variant: RegisteredVariant;
}

const props = defineProps<{
  taskId: string;
}>();

const route = useRoute();
const phase = ref<'loading' | 'missing' | 'error' | 'menu' | 'running' | 'finished'>('loading');
const tiles = ref<DemoTile[]>([]);
let isUnmounted = false;
let demoTask: { run: () => Promise<void>; abort: () => void } | null = null;
let loadingLogoParent: HTMLElement | null = null;
let loadingLogoObserver: MutationObserver | null = null;
let previousDisplayElement: Element | string | undefined;
let hasDemoDisplay = false;

function jsPsychDisplay(): JsPsychDisplay | undefined {
  return (window as Window & { initJsPsych?: JsPsychDisplay }).initJsPsych;
}

function showGameInTarget() {
  const jsPsych = jsPsychDisplay();
  const target = document.getElementById('jspsych-target');
  if (!jsPsych?.opts || !target) return;
  previousDisplayElement = jsPsych.opts.display_element;
  jsPsych.opts.display_element = target;
  hasDemoDisplay = true;
}

function restoreGameDisplay() {
  if (!hasDemoDisplay) return;
  const jsPsych = jsPsychDisplay();
  if (jsPsych?.opts) jsPsych.opts.display_element = previousDisplayElement;
  hasDemoDisplay = false;
}

function queryValue(value: DemoQuery[string]): string | undefined {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return undefined;
  const first = value.find((item) => typeof item === 'string' && item);
  return typeof first === 'string' ? first : undefined;
}

function routeQuery(): DemoQuery {
  const result: DemoQuery = {};
  for (const [key, value] of Object.entries(route.query)) {
    result[key] = Array.isArray(value) ? value.map((item) => item ?? null) : value;
  }
  return result;
}

function translationLocale(language: unknown): string | null {
  if (typeof language !== 'string' || !language.trim()) return null;
  const normalized = normalizeDemoLanguage(language.trim());
  if (normalized === 'all languages') return null;
  const available = Object.keys(languageOptions);
  if (available.length === 0) return language;
  return available.find((locale) => locale.toLowerCase() === normalized) ?? null;
}

function tileLanguageKey(language: unknown): string {
  return translationLocale(language) ?? (typeof language === 'string' ? language.trim().toLowerCase() : '');
}

function camelCaseTaskId(taskId: string): string {
  return taskId.toLowerCase().replace(/-([a-z])/g, (_, character: string) => character.toUpperCase());
}

function gameTabText(locale: string, suffix: 'Name' | 'Description'): string {
  const messages = i18n.global.getLocaleMessage(locale) as { gameTabs?: Record<string, string> };
  return messages.gameTabs?.[`${camelCaseTaskId(props.taskId)}${suffix}`] ?? '';
}

function languageName(language: unknown): string {
  const locale = translationLocale(language);
  if (locale && languageOptions[locale]?.languageMenu) return languageOptions[locale].languageMenu;
  return typeof language === 'string' ? language : '';
}

function demoDatabase() {
  FirebaseService.initialize(levanteFirebaseConfig.admin, firebaseJSON.emulators);
  return FirebaseService.db;
}

async function readRegisteredVariants(): Promise<{ image: string; variants: RegisteredVariant[] }> {
  const database = demoDatabase();
  const [taskSnap, variantsSnap] = await Promise.all([
    getDoc(doc(database, 'tasks', props.taskId)),
    getDocs(query(collection(database, 'tasks', props.taskId, 'variants'), where('registered', '==', true))),
  ]);
  const taskData = taskSnap.data();
  const image = typeof taskData?.image === 'string' ? taskData.image : '';
  const variants = variantsSnap.docs.map((variantDoc) => {
    const data = variantDoc.data();
    const params = data.params && typeof data.params === 'object' ? (data.params as Record<string, unknown>) : {};
    return {
      id: variantDoc.id,
      params,
      name: resolveVariantDisplayName({
        displayName: typeof data.displayName === 'string' ? data.displayName : null,
        name: typeof data.name === 'string' ? data.name : null,
      }),
    };
  });
  return { image, variants };
}

async function buildTiles(variants: RegisteredVariant[], image: string): Promise<DemoTile[]> {
  const locales = [
    ...new Set(
      variants.flatMap((variant) => {
        const locale = translationLocale(variant.params.language);
        return locale ? [locale] : [];
      }),
    ),
  ];
  await Promise.all(locales.map((locale) => loadTranslations(locale)));
  if (isUnmounted) return [];

  return variants.map((variant) => {
    const locale = translationLocale(variant.params.language);
    const key = tileLanguageKey(variant.params.language);
    const sharedLanguage = variants.filter((item) => tileLanguageKey(item.params.language) === key).length > 1;
    return {
      id: variant.id,
      name: locale ? gameTabText(locale, 'Name') || props.taskId : props.taskId,
      description: locale ? gameTabText(locale, 'Description') : '',
      languageName: languageName(variant.params.language),
      variantName: variant.name,
      showVariantName: sharedLanguage,
      image,
      variant,
    };
  });
}

function clearLoadingLogo() {
  loadingLogoObserver?.disconnect();
  loadingLogoObserver = null;
  loadingLogoParent?.remove();
  loadingLogoParent = null;
}

function rememberLoadingLogo() {
  const parent = document.getElementById('levante-logo-loading')?.parentElement;
  if (!parent) return;
  loadingLogoParent = parent;
  loadingLogoObserver = new MutationObserver(() => {
    if (!document.getElementById('levante-logo-loading')) clearLoadingLogo();
  });
  loadingLogoObserver.observe(parent, { childList: true });
}

async function launch(variant: RegisteredVariant) {
  if (isUnmounted || phase.value === 'running') return;
  phase.value = 'running';
  try {
    const { TaskLauncher } = await import('@levante-framework/core-tasks');
    const dev = (import.meta.env.VITE_FIREBASE_PROJECT ?? 'PROD').toUpperCase() === 'DEV';
    const gameParams = buildDemoGameParams(variant.params, routeQuery(), { dev, taskName: props.taskId });
    if (isUnmounted) return;
    demoTask = new TaskLauncher(null, gameParams, {}, logger);
    showGameInTarget();
    const pendingRun = demoTask.run();
    rememberLoadingLogo();
    await pendingRun;
    clearLoadingLogo();
    if (!isUnmounted) phase.value = 'finished';
  } catch (error) {
    clearLoadingLogo();
    demoTask?.abort();
    if (isUnmounted) return;
    phase.value = 'error';
    logger.error(new Error('Failed to start demo task', { cause: error }), {
      tags: { function: 'launch', component: 'DemoTask' },
      taskId: props.taskId,
    });
  } finally {
    restoreGameDisplay();
  }
}

onMounted(async () => {
  if (isExcludedDemoTask(props.taskId)) {
    phase.value = 'missing';
    return;
  }

  try {
    const { image, variants } = await readRegisteredVariants();
    if (isUnmounted) return;
    const choice = selectDemoVariants(variants, queryValue(route.query.lng));
    if (choice.mode === 'launch') {
      await launch(choice.variant);
      return;
    }
    tiles.value = await buildTiles(choice.variants, image);
    if (!isUnmounted) phase.value = 'menu';
  } catch (error) {
    if (isUnmounted) return;
    phase.value = 'error';
    logger.error(new Error('Failed to read demo task', { cause: error }), {
      tags: { function: 'onMounted', component: 'DemoTask' },
      taskId: props.taskId,
    });
  }
});

onBeforeUnmount(() => {
  isUnmounted = true;
  clearLoadingLogo();
  demoTask?.abort();
});
</script>

<style scoped>
.demo-task__status,
.demo-cards {
  padding: 2rem;
}

.demo-task__status p {
  margin: 0;
  color: var(--text-color);
}

.demo-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 1.25rem;
}

.demo-card {
  display: flex;
  gap: 1rem;
  width: 300px;
  margin: 0;
  padding: 0.75rem 1rem 0.75rem 0.75rem;
  border: 0;
  border-radius: 0.75rem;
  background: var(--surface-card);
  font: inherit;
  box-shadow:
    rgba(0, 0, 0, 0.07) 0px 1px 2px,
    rgba(0, 0, 0, 0.07) 0px 2px 4px,
    rgba(0, 0, 0, 0.07) 0px 4px 8px;
  color: var(--text-color);
  text-align: left;
  cursor: pointer;
}

.demo-card:hover {
  box-shadow:
    rgba(0, 0, 0, 0.07) 0px 1px 2px,
    rgba(0, 0, 0, 0.07) 0px 2px 4px,
    rgba(0, 0, 0, 0.07) 0px 4px 8px,
    rgba(0, 0, 0, 0.07) 0px 8px 16px,
    rgba(0, 0, 0, 0.07) 0px 16px 32px;
}

.demo-card__thumbnail {
  flex: 0 0 88px;
  width: 88px;
  height: 88px;
  background-color: var(--surface-200, #e5e7eb);
  background-repeat: no-repeat;
  background-position: center;
  background-size: cover;
  border-radius: 0.5rem;
}

.demo-card__content {
  display: flex;
  flex: 1;
  flex-direction: column;
  margin: 0;
  padding: 0.5rem 0;
}

.demo-card__name,
.demo-card__description,
.demo-card__language,
.demo-card__variant {
  display: block;
  margin: 0;
}

.demo-card__name {
  font-weight: 600;
}

.demo-card__description,
.demo-card__language,
.demo-card__variant {
  margin-top: 0.25rem;
  font-size: 12px;
}
</style>

<style>
@import '@levante-framework/core-tasks/lib/resources/core-tasks.css';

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
