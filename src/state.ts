import { useMemo, useSyncExternalStore } from 'react';
import RNRecorder from './NativeRNRecorder';
import type { Recorder } from './index';

export type RecorderStatus =
  | 'idle'
  | 'preparing'
  | 'recording'
  | 'recordingPaused'
  | 'ready'
  | 'playing'
  | 'playbackPaused';

export type RecorderState = Readonly<{
  status: RecorderStatus;
  preparationSeconds: number;
  isRecording: boolean;
  isPaused: boolean;
  isPlaying: boolean;
  duration: number;
  position: number;
  metering: number | null;
  uri: string | null;
}>;

const transitions = new Set<() => void>();

export function subscribeTransitions(notify: () => void) {
  transitions.add(notify);
  return () => {
    transitions.delete(notify);
  };
}

const listeners = new Map<() => void, number>();
let timer: ReturnType<typeof setInterval> | undefined;
let pending = false;
let state = snapshot('idle');

function snapshot(
  status: RecorderStatus,
  uri: string | null = null,
  duration = 0,
  position = 0,
  preparationSeconds = 0
): RecorderState {
  return {
    status,
    preparationSeconds,
    isRecording: status === 'recording',
    isPlaying: status === 'playing',
    isPaused: status === 'recordingPaused' || status === 'playbackPaused',
    duration,
    position:
      status === 'recording' || status === 'recordingPaused'
        ? duration
        : Math.max(0, Math.min(position, duration)),
    metering: null,
    uri,
  };
}

async function poll() {
  if (pending) return;
  const previous = state;
  pending = true;
  try {
    if (previous.isPlaying) {
      const position = await RNRecorder.getPlaybackPosition();
      if (state !== previous || !listeners.size) return;
      state = {
        ...previous,
        position: Math.max(0, Math.min(position, previous.duration)),
      };
    } else {
      const { duration, metering } = await RNRecorder.getProgress();
      if (state !== previous || !listeners.size) return;
      state = { ...previous, duration, position: duration, metering };
    }
    listeners.forEach((_, notify) => notify());
  } catch (error) {
    if (state === previous) {
      clearInterval(timer);
      console.warn('RNRecorder progress unavailable', error);
    }
  } finally {
    pending = false;
  }
}

function schedule() {
  clearInterval(timer);
  if ((state.isRecording || state.isPlaying) && listeners.size) {
    timer = setInterval(poll, Math.min(...listeners.values()));
  }
}

export function transition(...args: Parameters<typeof snapshot>) {
  state = snapshot(...args);
  transitions.forEach((notify) => notify());
  schedule();
  listeners.forEach((_, notify) => notify());
}

export function subscribe(notify: () => void, interval = 100) {
  if (!Number.isFinite(interval) || interval <= 0) {
    throw new RangeError(
      'Expected a positive progress interval in milliseconds'
    );
  }
  listeners.set(notify, interval);
  schedule();
  return () => {
    listeners.delete(notify);
    schedule();
  };
}

export const getState = () => state;

type Selector<T> = (value: RecorderState) => T;

export function useRecorderState(
  recorder: Recorder,
  interval?: number
): RecorderState;
export function useRecorderState<T>(
  recorder: Recorder,
  selector: Selector<T>,
  interval?: number
): T;
export function useRecorderState<T>(
  recorder: Recorder,
  selectOrInterval?: Selector<T> | number,
  interval = 100
) {
  const ms = typeof selectOrInterval === 'number' ? selectOrInterval : interval;
  const listen = useMemo(
    () => (notify: () => void) => recorder.subscribe(notify, ms),
    [recorder, ms]
  );
  const read = useMemo(() => {
    let previous: RecorderState | undefined;
    let result: T | RecorderState;
    return () => {
      const current = recorder.getState();
      if (previous !== current) {
        result =
          typeof selectOrInterval === 'function'
            ? selectOrInterval(current)
            : current;
        previous = current;
      }
      return result;
    };
  }, [recorder, selectOrInterval]);
  return useSyncExternalStore(listen, read);
}
