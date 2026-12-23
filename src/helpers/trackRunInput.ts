type PressType = 'touch' | 'mouse' | 'keyboard';
type RunData = Record<string, unknown>;

interface RunRecorder {
  startRun: (metadata?: RunData) => Promise<unknown>;
  writeTrial: (trial: RunData, ...rest: unknown[]) => Promise<unknown>;
}

const PRESS_TYPES: Record<string, PressType> = { touch: 'touch', pen: 'touch', mouse: 'mouse' };

let lastPress: PressType | undefined;

function onPointerDown(event: PointerEvent) {
  lastPress = PRESS_TYPES[event.pointerType];
}

function onKeyDown() {
  lastPress = 'keyboard';
}

// Re-adding the same function is a no-op, so this is safe to call for every run. The listeners are never
// removed on finishRun, because core tasks call it at 80% completion and keep saving trials afterwards.
function listenForPresses() {
  lastPress = undefined;
  window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyDown, { capture: true, passive: true });
}

function hasResponse(trial: RunData) {
  if (trial.timedOut) return false;
  if (Array.isArray(trial.response)) return trial.response.length > 0;
  return trial.response !== undefined && trial.response !== null;
}

/** Returns a copy of the trial whose response source says how the child answered, when that is known. */
export function addResponseSource(trial: RunData, press: PressType | undefined): RunData {
  // Core tasks save `responseSource` and ROAR tasks save `response_source`. Both become `response_source` in Redivis.
  const field = 'responseSource' in trial ? 'responseSource' : 'response_source';
  const source = trial[field];

  // A key press can activate a focused button, so `button` is only refined by a pointer press.
  if (source === 'button') return press && press !== 'keyboard' ? { ...trial, [field]: press } : trial;
  if (!source && press && hasResponse(trial)) return { ...trial, [field]: press };
  return trial;
}

function getBrowser(userAgent: string) {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return 'Edge';
  if (/SamsungBrowser\//.test(userAgent)) return 'Samsung Internet';
  if (/OPR\//.test(userAgent)) return 'Opera';
  if (/Firefox\/|FxiOS\//.test(userAgent)) return 'Firefox';
  if (/Chrome\/|CriOS\//.test(userAgent)) return 'Chrome';
  if (/Safari\//.test(userAgent)) return 'Safari';
  return 'unknown';
}

/** Device details saved on the run. The raw signals are kept so `deviceType` can be recalculated later. */
export function getDeviceFields() {
  const { userAgent, maxTouchPoints = 0 } = navigator;
  const matches = (query: string) => window.matchMedia(query).matches;
  const touchCapable = maxTouchPoints > 0 || matches('(any-pointer: coarse)');
  const primaryPointer = matches('(pointer: coarse)') ? 'touch' : matches('(pointer: fine)') ? 'mouse' : 'unknown';

  // iPads report themselves as Macs by default, but no Mac has a touchscreen.
  const isIpad = /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  const isAndroid = /Android/.test(userAgent);

  let deviceOs = 'unknown';
  if (isIpad || /iPhone|iPod/.test(userAgent)) deviceOs = 'iOS';
  else if (isAndroid) deviceOs = 'Android';
  else if (/Windows/.test(userAgent)) deviceOs = 'Windows';
  else if (/CrOS/.test(userAgent)) deviceOs = 'Chrome OS';
  else if (/Macintosh/.test(userAgent)) deviceOs = 'macOS';
  else if (/Linux/.test(userAgent)) deviceOs = 'Linux';

  // Android tablets that request desktop sites report themselves as Linux.
  const isDesktopModeTablet = deviceOs === 'Linux' && touchCapable && primaryPointer === 'touch';

  let deviceType = 'computer';
  if (deviceOs === 'unknown') deviceType = 'unknown';
  else if (/iPhone|iPod/.test(userAgent) || (isAndroid && /Mobile/.test(userAgent))) deviceType = 'phone';
  else if (isIpad || isAndroid || isDesktopModeTablet) deviceType = 'tablet';

  return {
    deviceType,
    deviceOs,
    deviceBrowser: getBrowser(userAgent),
    touchCapable,
    finePointerCapable: matches('(any-pointer: fine)'),
    primaryPointer,
    maxTouchPoints,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  };
}

// Tracking must never stop a task from starting or a trial from being saved.
function withFallback<T>(compute: () => T, fallback: T): T {
  try {
    return compute();
  } catch {
    return fallback;
  }
}

/**
 * Records how the child answers each trial (touch, mouse or keyboard) and which device the run used, by
 * adding to the data a task passes to `startRun` and `writeTrial`. Everything else passes through unchanged.
 */
export function trackRunInput(recorder: Partial<RunRecorder>) {
  if (!recorder.startRun || !recorder.writeTrial) return;

  const startRun = recorder.startRun.bind(recorder);
  const writeTrial = recorder.writeTrial.bind(recorder);

  recorder.startRun = (metadata) => {
    withFallback(listenForPresses, undefined);
    return startRun(withFallback<RunData | undefined>(() => ({ ...metadata, ...getDeviceFields() }), metadata));
  };

  recorder.writeTrial = (trial, ...rest) => {
    const press = lastPress;
    lastPress = undefined;
    return writeTrial(
      withFallback(() => addResponseSource(trial, press), trial),
      ...rest,
    );
  };
}
