import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeviceFields, trackRunInput } from './trackRunInput';

const UA = {
  androidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
  androidPhone: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
};

function mockDevice(userAgent: string, maxTouchPoints = 0, pointers: string[] = []) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: pointers.includes(query) }));
}

function pressPointer(pointerType: string) {
  window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType }));
}

function pressKey() {
  window.dispatchEvent(new Event('keydown'));
}

function createRecorder() {
  const startRun = vi.fn().mockResolvedValue(true);
  const writeTrial = vi.fn().mockResolvedValue(undefined);
  const recorder = { startRun, writeTrial };
  trackRunInput(recorder);
  return { recorder, startRun, writeTrial };
}

beforeEach(() => mockDevice(UA.windows, 0, ['(pointer: fine)', '(any-pointer: fine)']));
afterEach(() => vi.unstubAllGlobals());

describe('trackRunInput trials', () => {
  it.each([
    ['touch', 'touch'],
    ['pen', 'touch'],
    ['mouse', 'mouse'],
    ['', 'button'],
  ])('saves a button answer made with pointer type "%s" as %s', async (pointerType, expected) => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer(pointerType);
    await recorder.writeTrial({ responseSource: 'button', response: 'a' });
    expect(writeTrial).toHaveBeenCalledWith({ responseSource: expected, response: 'a' });
  });

  it('keeps keyboard, and saves keyboard when a key activated a button', async () => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('mouse');
    await recorder.writeTrial({ responseSource: 'keyboard', response: 'left' });
    pressKey();
    await recorder.writeTrial({ responseSource: 'button', response: 'a' });
    expect(writeTrial.mock.calls.map(([trial]) => trial.responseSource)).toEqual(['keyboard', 'keyboard']);
  });

  it('uses the latest press', async () => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('mouse');
    pressPointer('touch');
    await recorder.writeTrial({ responseSource: 'button', response: 'a' });
    expect(writeTrial.mock.calls[0]?.[0].responseSource).toBe('touch');
  });

  it('keeps the ROAR field name and never writes both', async () => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('touch');
    await recorder.writeTrial({ response_source: 'button', button_response: 1 });
    expect(writeTrial).toHaveBeenCalledWith({ response_source: 'touch', button_response: 1 });
  });

  it.each([
    ['core', { responseSource: undefined, response: 'a' }, { responseSource: 'touch', response: 'a' }],
    ['ROAR', { response: 0 }, { response_source: 'touch', response: 0 }],
  ])('fills in a missing source on an answered %s trial', async (_label, trial, expected) => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('touch');
    await recorder.writeTrial(trial);
    expect(writeTrial).toHaveBeenCalledWith(expected);
  });

  it.each([
    ['timed out', { responseSource: undefined, response: 'a', timedOut: true }],
    ['null', { responseSource: undefined, response: null }],
    ['empty', { responseSource: undefined, response: [] }],
    ['missing', {}],
  ])('leaves the source blank when the response is %s, even after an earlier press', async (_label, trial) => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('touch');
    await recorder.writeTrial(trial);
    expect(writeTrial.mock.calls[0]?.[0]).toBe(trial);
  });

  it('does not carry a press over to the next trial or the next run', async () => {
    const { recorder, writeTrial } = createRecorder();
    await recorder.startRun();
    pressPointer('touch');
    await recorder.writeTrial({ responseSource: 'button' });
    await recorder.writeTrial({ responseSource: 'button' });
    pressPointer('touch');
    await recorder.startRun();
    await recorder.writeTrial({ responseSource: 'button' });
    expect(writeTrial.mock.calls.map(([trial]) => trial.responseSource)).toEqual(['touch', 'button', 'button']);
  });

  it('does not change the trial object the task holds, and passes other arguments through', async () => {
    const { recorder, writeTrial } = createRecorder();
    const trial = { responseSource: 'button' };
    const computedScoreCallback = vi.fn();
    await recorder.startRun();
    pressPointer('touch');
    await recorder.writeTrial(trial, computedScoreCallback);
    expect(trial.responseSource).toBe('button');
    expect(writeTrial).toHaveBeenCalledWith({ responseSource: 'touch' }, computedScoreCallback);
  });

  it('still reports save errors to the task', async () => {
    const { recorder, writeTrial } = createRecorder();
    writeTrial.mockRejectedValue(new Error('offline'));
    await expect(recorder.writeTrial({})).rejects.toThrow('offline');
  });

  it('leaves an object without the expected methods alone', () => {
    const recorder = {};
    expect(() => trackRunInput(recorder)).not.toThrow();
    expect(recorder).toEqual({});
  });

  it('calls the original methods on the original object', async () => {
    class Recorder {
      saved: unknown[] = [];
      async startRun() {
        this.saved.push('started');
      }
      async writeTrial(trial: Record<string, unknown>) {
        this.saved.push(trial);
      }
    }
    const recorder = new Recorder();
    trackRunInput(recorder);
    await recorder.startRun();
    await recorder.writeTrial({ correct: true });
    expect(recorder.saved).toEqual(['started', { correct: true }]);
  });
});

describe('trackRunInput device fields', () => {
  it('adds device fields and keeps existing run metadata', async () => {
    const { recorder, startRun } = createRecorder();
    await recorder.startRun({ existing: 1 });
    expect(startRun).toHaveBeenCalledWith(expect.objectContaining({ existing: 1, deviceType: 'computer' }));
  });

  it('starts the run with the original metadata if device detection fails', async () => {
    vi.stubGlobal('matchMedia', () => {
      throw new Error('unsupported');
    });
    const { recorder, startRun } = createRecorder();
    await recorder.startRun({ existing: 1 });
    expect(startRun).toHaveBeenCalledWith({ existing: 1 });
  });

  const coarse = ['(pointer: coarse)', '(any-pointer: coarse)'];
  const fine = ['(pointer: fine)', '(any-pointer: fine)'];

  it.each([
    ['Android tablet', UA.androidTablet, 5, coarse, 'tablet', 'Android', 'Chrome'],
    ['Android tablet in desktop mode', UA.linux, 5, coarse, 'tablet', 'Linux', 'Chrome'],
    ['Android phone', UA.androidPhone, 5, coarse, 'phone', 'Android', 'Chrome'],
    ['iPad reporting as a Mac', UA.mac, 5, coarse, 'tablet', 'iOS', 'Safari'],
    ['iPhone', UA.iphone, 5, coarse, 'phone', 'iOS', 'Safari'],
    ['Mac', UA.mac, 0, fine, 'computer', 'macOS', 'Safari'],
    ['Windows touchscreen laptop', UA.windows, 10, [...fine, '(any-pointer: coarse)'], 'computer', 'Windows', 'Edge'],
    ['Chromebook', UA.chromebook, 10, [...fine, '(any-pointer: coarse)'], 'computer', 'Chrome OS', 'Chrome'],
    ['Linux computer', UA.linux, 0, fine, 'computer', 'Linux', 'Chrome'],
    ['unrecognized device', 'something else', 0, [], 'unknown', 'unknown', 'unknown'],
  ])('detects %s', (_label, userAgent, touchPoints, pointers, deviceType, deviceOs, deviceBrowser) => {
    mockDevice(userAgent, touchPoints, pointers);
    expect(getDeviceFields()).toMatchObject({ deviceType, deviceOs, deviceBrowser, maxTouchPoints: touchPoints });
  });
});
