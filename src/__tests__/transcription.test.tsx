import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import {
  useRecorder,
  useTranscription,
  type TranscriptionState,
} from '../index';
import native from '../NativeRNRecorder';

jest.mock('../NativeRNRecorder', () => ({
  record: jest.fn(),
  pause: jest.fn(() => Promise.resolve(500)),
  resume: jest.fn(),
  reset: jest.fn(),
  deleteRecording: jest.fn(),
  stop: jest.fn(() =>
    Promise.resolve({ uri: 'file:///clip.m4a', duration: 1200 })
  ),
  startTranscription: jest.fn(),
  stopTranscription: jest.fn(),
  onSpeech: jest.fn(() => ({ remove: jest.fn() })),
  onPreparation: jest.fn(() => ({ remove: jest.fn() })),
  onInterruption: jest.fn(() => ({ remove: jest.fn() })),
}));

let root: ReactTestRenderer;
let speech: TranscriptionState;
let recorder: ReturnType<typeof useRecorder>;

function Captions({ hints }: { hints?: string[] }) {
  recorder = useRecorder();
  speech = useTranscription(recorder, { phraseHints: hints });
  return null;
}

function segment() {
  const [id] = jest.mocked(native.startTranscription).mock.calls.at(-1)!;
  const [emit] = jest.mocked(native.onSpeech).mock.calls.at(-1)!;
  return (kind: string, text = '') => emit({ id, kind, text });
}

beforeEach(async () => {
  await act(async () => {
    root = create(<Captions />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    await recorder.reset();
  });
  jest.clearAllMocks();
});

test('waits for calibration, replaces interim text and accepts finals after stop', async () => {
  await act(async () => {
    await recorder.record();
  });
  expect(speech.isTranscribing).toBe(false);
  const emit = segment();
  await act(async () => {
    jest.mocked(native.onPreparation).mock.calls[0]![0](0);
    emit('partial', 'Good');
    emit('partial', 'Good morning');
  });
  expect(speech).toMatchObject({
    isTranscribing: true,
    interimTranscript: 'Good morning',
    transcript: '',
  });
  await act(async () => {
    emit('final', 'Good morning.');
    await recorder.stopRecording();
  });
  expect(native.stopTranscription).toHaveBeenCalledWith(false);
  expect(speech.isTranscribing).toBe(false);
  await act(async () => {
    emit('final', 'Hello, how are you?');
    emit('end');
  });
  expect(speech).toMatchObject({
    transcript: 'Good morning. Hello, how are you?',
    interimTranscript: '',
  });
  await act(async () => {
    await recorder.record();
    emit('final', 'stale');
  });
  expect(speech.transcript).toBe('');
});

test('interruption and resume preserve completed phrases and reset ignores pending words', async () => {
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls[0]![0](0);
    segment()('final', 'First.');
    jest.mocked(native.onInterruption).mock.calls[0]![0](500);
  });
  expect(speech.isTranscribing).toBe(false);
  expect(native.stopTranscription).toHaveBeenCalledWith(false);
  await act(async () => {
    segment()('end');
    await recorder.resume();
    segment()('final', 'Second.');
  });
  expect(speech).toMatchObject({
    transcript: 'First. Second.',
    isTranscribing: true,
  });
  const emit = segment();
  await act(async () => {
    await recorder.reset();
    emit('partial', 'late');
  });
  expect(speech).toMatchObject({
    transcript: '',
    interimTranscript: '',
    isTranscribing: false,
  });
  expect(native.stopTranscription).toHaveBeenLastCalledWith(true);
});

test('speech permission denial still allows the audio file to finish', async () => {
  jest
    .mocked(native.startTranscription)
    .mockRejectedValueOnce(new Error('Speech denied'));
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls[0]![0](0);
  });
  expect(speech).toMatchObject({
    isTranscribing: false,
    error: 'Speech denied',
  });
  await act(async () => {
    expect((await recorder.stopRecording()).uri).toBe('file:///clip.m4a');
  });
});

test('shares one recognizer and cancels when the last hook unmounts', async () => {
  await act(async () => {
    root.update(
      <>
        <Captions />
        <Captions />
      </>
    );
  });
  await act(async () => {
    await recorder.record();
  });
  expect(native.startTranscription).toHaveBeenCalledTimes(1);
  await act(async () => {
    root.update(<Captions />);
  });
  expect(native.stopTranscription).not.toHaveBeenCalled();
  await act(async () => {
    root.update(<></>);
  });
  expect(native.stopTranscription).toHaveBeenCalledWith(true);
  await act(async () => {
    await recorder.reset();
    await recorder.record();
  });
  expect(native.startTranscription).toHaveBeenCalledTimes(1);
});

test('manual pause accepts a late final and a recognition error leaves recording active', async () => {
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls[0]![0](0);
    segment()('partial', 'First');
    await recorder.pause();
  });
  expect(speech.isTranscribing).toBe(false);
  await act(async () => {
    segment()('final', 'First.');
    segment()('end');
    await recorder.resume();
    segment()('error', 'Recognition unavailable');
  });
  expect(speech).toMatchObject({
    transcript: 'First.',
    error: 'Recognition unavailable',
    isTranscribing: false,
  });
  expect(recorder.getState().isRecording).toBe(true);
});

test('hints guide the recognizer without rewriting legitimate words', async () => {
  await act(async () => {
    root.update(<Captions hints={['lives at', ' lives at ', '']} />);
  });
  await act(async () => {
    await recorder.record();
    segment()('final', 'She leaves at noon.');
  });
  expect(native.startTranscription).toHaveBeenCalledWith(expect.any(Number), [
    'lives at',
  ]);
  expect(speech.transcript).toBe('She leaves at noon.');
});

test('deleting a take clears captions and ignores late speech events', async () => {
  await act(async () => {
    await recorder.record();
    const emit = segment();
    emit('final', 'Test');
    await recorder.stopRecording();
    await recorder.deleteRecording();
    emit('final', 'Late');
  });
  expect(speech.transcript).toBe('');
  expect(native.stopTranscription).toHaveBeenCalledWith(true);
});
