import { useLayoutEffect, useSyncExternalStore } from 'react';
import RNRecorder from './NativeRNRecorder';
import { subscribeTransitions } from './state';
import type { Recorder } from './index';

export type TranscriptionState = Readonly<{
  transcript: string;
  interimTranscript: string;
  isTranscribing: boolean;
  error: string | null;
}>;

const empty: TranscriptionState = {
  transcript: '',
  interimTranscript: '',
  isTranscribing: false,
  error: null,
};

let state = empty;
let generation = 0;
let subscription: ReturnType<typeof RNRecorder.onSpeech> | undefined;
const phraseLists = new Set<readonly string[]>();
const listeners = new Set<() => void>();

function publish(change: Partial<TranscriptionState>) {
  state = { ...state, ...change };
  listeners.forEach((notify) => notify());
}

function detach() {
  subscription?.remove();
  subscription = undefined;
}

export function clearTranscription() {
  if (subscription) {
    detach();
    RNRecorder.stopTranscription(true);
  }
  if (state !== empty) {
    state = empty;
    listeners.forEach((notify) => notify());
  }
}

export function finishTranscription() {
  if (subscription) RNRecorder.stopTranscription(false);
}

export async function startTranscription(resuming: boolean) {
  if (!resuming) clearTranscription();
  if (!listeners.size) return;
  if (subscription) {
    detach();
    RNRecorder.stopTranscription(true);
  }
  const id = ++generation;
  publish({ error: null, interimTranscript: '' });
  subscription = RNRecorder.onSpeech((event) => {
    if (!subscription || generation !== id || event.id !== id) return;
    const { kind, text } = event;
    if (kind === 'partial') {
      publish({ interimTranscript: text });
    } else if (kind === 'final') {
      publish({
        transcript: [state.transcript, text.trim()].filter(Boolean).join(' '),
        interimTranscript: '',
      });
    } else {
      detach();
      publish({
        isTranscribing: false,
        interimTranscript: '',
        error: kind === 'error' ? text : null,
      });
    }
  });
  try {
    const hints = new Set<string>();
    phraseLists.forEach((list) => list.forEach((phrase) => hints.add(phrase)));
    await RNRecorder.startTranscription(id, [...hints]);
    if (subscription && generation === id) publish({ isTranscribing: true });
  } catch (error) {
    if (!subscription || generation !== id) return;
    detach();
    publish({ error: error instanceof Error ? error.message : String(error) });
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) clearTranscription();
  };
}

export function useTranscription(
  recorder: Recorder,
  { phraseHints }: { phraseHints?: readonly string[] } = {}
): TranscriptionState {
  useLayoutEffect(() => {
    if (!phraseHints?.length) return;
    const phrases = phraseHints.map((phrase) => phrase.trim()).filter(Boolean);
    phraseLists.add(phrases);
    return () => {
      phraseLists.delete(phrases);
    };
  }, [phraseHints]);
  const recording = useSyncExternalStore(
    subscribeTransitions,
    () => recorder.getState().isRecording
  );
  const speech = useSyncExternalStore(subscribe, () => state);
  return speech.isTranscribing && !recording
    ? { ...speech, isTranscribing: false }
    : speech;
}
