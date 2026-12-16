import { PermissionsAndroid, Platform } from 'react-native';
import RNRecorder from './NativeRNRecorder';
import { getState, subscribe, transition } from './state';
import {
  clearTranscription,
  finishTranscription,
  startTranscription,
} from './transcription';

export { useTranscription, type TranscriptionState } from './transcription';
export { Waveform, type WaveformProps, type WaveformPreset } from './Waveform';

export {
  useRecorderState,
  type RecorderStatus,
  type RecorderState,
} from './state';

let busy = false;
let playbackEnd: ReturnType<typeof RNRecorder.onPlaybackEnd> | undefined;
let interruption: ReturnType<typeof RNRecorder.onInterruption> | undefined;
let preparation: ReturnType<typeof RNRecorder.onPreparation> | undefined;

async function command<T>(action: () => Promise<T>): Promise<T> {
  if (busy) {
    throw Object.assign(new Error('Recorder command in progress'), {
      code: 'E_BUSY',
    });
  }
  busy = true;
  try {
    return await action();
  } finally {
    busy = false;
  }
}

function unsubscribe() {
  preparation?.remove();
  preparation = undefined;
  playbackEnd?.remove();
  playbackEnd = undefined;
  interruption?.remove();
  interruption = undefined;
}

async function startCapture(resuming: boolean) {
  const duration = resuming ? getState().duration : 0;
  const warmup = Platform.OS === 'ios' ? 2 : 0;
  let seconds = resuming ? getState().preparationSeconds : warmup;
  const subscription = RNRecorder.onInterruption((elapsed) => {
    if (interruption !== subscription) return;
    unsubscribe();
    finishTranscription();
    transition('recordingPaused', null, elapsed, 0, elapsed ? 0 : seconds);
  });
  interruption = subscription;
  try {
    if (seconds > 0) {
      preparation = RNRecorder.onPreparation((remaining) => {
        if (interruption !== subscription || seconds === 0) return;
        seconds = remaining;
        transition(seconds ? 'preparing' : 'recording', null, 0, 0, seconds);
      });
    }
    await startTranscription(resuming);
    if (resuming) await RNRecorder.resume();
    else await RNRecorder.record();
    if (interruption === subscription) {
      transition(
        seconds ? 'preparing' : 'recording',
        null,
        duration,
        0,
        seconds
      );
    }
  } catch (error) {
    clearTranscription();
    unsubscribe();
    throw error;
  }
}

export function record() {
  return command(async () => {
    const { status } = getState();
    if (status !== 'idle' && status !== 'ready') {
      throw Object.assign(new Error('Recorder already active'), {
        code: 'E_BUSY',
      });
    }
    if (Platform.OS === 'android') {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
      );
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        throw Object.assign(new Error('Microphone access denied'), {
          code: 'E_PERMISSION',
        });
      }
    }
    await startCapture(false);
  });
}

export function pause() {
  return command(async () => {
    const state = getState();
    if (state.isPlaying) {
      const position = await RNRecorder.stopPlayback();
      if (getState().isPlaying) {
        unsubscribe();
        transition('playbackPaused', state.uri, state.duration, position);
      }
      return;
    }
    const duration = await RNRecorder.pause();
    finishTranscription();
    unsubscribe();
    transition(
      'recordingPaused',
      null,
      duration,
      0,
      duration ? 0 : getState().preparationSeconds
    );
  });
}

export function resume() {
  return command(async () => {
    if (getState().status === 'playbackPaused') return startPlayback();
    if (!getState().isPaused) {
      throw Object.assign(new Error('Recorder is not paused'), {
        code: 'E_STATE',
      });
    }
    await startCapture(true);
  });
}

function currentClip() {
  const { uri, duration, position, status } = getState();
  if (!uri) {
    throw Object.assign(new Error('No recording available'), {
      code: 'E_STATE',
    });
  }
  return { uri, duration, position, status };
}

async function startPlayback() {
  const { uri, duration, position, status } = currentClip();
  if (status === 'playing') return;
  const end = RNRecorder.onPlaybackEnd((success) => {
    if (playbackEnd !== end) return;
    unsubscribe();
    transition('ready', uri, duration, success ? duration : 0);
    if (!success) console.warn('RNRecorder playback failed');
  });
  playbackEnd = end;
  interruption = RNRecorder.onInterruption((elapsed) => {
    if (playbackEnd !== end) return;
    unsubscribe();
    transition('playbackPaused', uri, duration, elapsed);
  });
  try {
    const start = await RNRecorder.play(
      uri,
      position >= duration ? 0 : position
    );
    if (playbackEnd === end) transition('playing', uri, duration, start);
  } catch (error) {
    unsubscribe();
    throw error;
  }
}

export function play() {
  return command(startPlayback);
}

export function stopPlayback() {
  return command(async () => {
    const { uri, duration, status } = currentClip();
    if (status === 'playing') await RNRecorder.stopPlayback();
    unsubscribe();
    transition('ready', uri, duration);
  });
}

export function seekTo(ms: number) {
  return command(async () => {
    if (!Number.isFinite(ms)) {
      throw new RangeError('Expected a finite position in milliseconds');
    }
    const { uri, duration, status } = currentClip();
    const target = Math.max(0, Math.min(ms, duration));
    if (status !== 'playing') {
      transition(status, uri, duration, target);
    } else if (target === duration) {
      await RNRecorder.stopPlayback();
      unsubscribe();
      transition('ready', uri, duration, duration);
    } else {
      const position = await RNRecorder.seekTo(target);
      if (getState().isPlaying) transition('playing', uri, duration, position);
    }
  });
}

export function deleteRecording() {
  return command(async () => {
    if (getState().status !== 'ready') {
      throw Object.assign(new Error('Stop playback before deleting a take'), {
        code: 'E_STATE',
      });
    }
    await RNRecorder.deleteRecording();
    clearTranscription();
    unsubscribe();
    transition('idle');
  });
}

export function reset() {
  return command(async () => {
    try {
      if (getState().isPlaying) await RNRecorder.stopPlayback();
      await RNRecorder.reset();
    } finally {
      clearTranscription();
      unsubscribe();
      transition('idle');
    }
  });
}

export function stopRecording() {
  return command(async () => {
    if (getState().isPlaying || getState().status === 'playbackPaused') {
      throw Object.assign(new Error('No active recording'), { code: 'E_IDLE' });
    }
    try {
      const recording = await RNRecorder.stop();
      finishTranscription();
      transition('ready', recording.uri, recording.duration);
      return recording;
    } catch (error) {
      const { status, isRecording, isPaused } = getState();
      if (status === 'preparing' || isRecording || isPaused) {
        clearTranscription();
        transition('idle');
      }
      throw error;
    } finally {
      unsubscribe();
    }
  });
}

export async function stop() {
  const { uri } = await stopRecording();
  return { uri };
}

const recorder = {
  record,
  play,
  stopPlayback,
  seekTo,
  pause,
  resume,
  stopRecording,
  deleteRecording,
  reset,
  getState,
  subscribe,
};
export type Recorder = typeof recorder;

export function useRecorder(): Recorder {
  return recorder;
}
