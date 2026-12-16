import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import {
  useRecorder,
  useRecorderState,
  type Recorder,
  type RecorderState,
} from '../index';
import native from '../NativeRNRecorder';

jest.mock('../NativeRNRecorder', () => ({
  record: jest.fn(),
  onPreparation: jest.fn(() => ({ remove: jest.fn() })),
  pause: jest.fn(),
  resume: jest.fn(),
  reset: jest.fn(),
  onInterruption: jest.fn(() => ({ remove: jest.fn() })),
  stop: jest.fn(),
  getProgress: jest.fn(),
}));

test('selectors skip meter updates and stop ignores late progress', async () => {
  jest.useFakeTimers();
  let recorder!: Recorder;
  let root!: ReactTestRenderer;
  const states: RecorderState[] = [];
  const recording: boolean[] = [];

  function Timer() {
    recorder = useRecorder();
    states.push(useRecorderState(recorder, 50));
    return null;
  }
  function Button() {
    recording.push(
      useRecorderState(useRecorder(), (state) => state.isRecording)
    );
    return null;
  }

  try {
    await act(async () => {
      root = create(
        <>
          <Timer />
          <Button />
        </>
      );
    });
    expect(states.at(-1)?.status).toBe('idle');
    await act(async () => {
      await recorder.record();
      jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
    });
    jest
      .mocked(native.getProgress)
      .mockResolvedValueOnce({ duration: 50, metering: -22 });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
    });
    expect(states.at(-1)).toMatchObject({
      status: 'recording',
      position: 50,
      duration: 50,
      metering: -22,
    });
    expect(recording).toEqual([false, true]);

    let resolve!: (progress: { duration: number; metering: number }) => void;
    jest.mocked(native.getProgress).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
    });
    const result = { uri: 'file:///test.m4a', duration: 110 };
    jest.mocked(native.stop).mockResolvedValueOnce(result);
    await act(async () => {
      await expect(recorder.stopRecording()).resolves.toEqual(result);
      resolve({ duration: 100, metering: -8 });
    });
    expect(states.at(-1)).toMatchObject({
      ...result,
      status: 'ready',
      position: 0,
      metering: null,
    });
    expect(recording).toEqual([false, true, false]);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    expect(native.getProgress).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => {
      root.unmount();
    });
    jest.useRealTimers();
  }
});

test('interruptions freeze progress until resume, then reset clears the take', async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  let recorder!: Recorder;
  let root!: ReactTestRenderer;
  let state!: RecorderState;

  function Timer() {
    recorder = useRecorder();
    state = useRecorderState(recorder, 100);
    return null;
  }

  try {
    await act(async () => {
      root = create(<Timer />);
    });
    await act(async () => {
      await recorder.record();
      jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
    });
    const interrupted = jest.mocked(native.onInterruption).mock.calls[0]![0];
    await act(async () => {
      interrupted(532);
      await jest.advanceTimersByTimeAsync(1000);
    });
    expect(native.getProgress).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      status: 'recordingPaused',
      duration: 532,
      position: 532,
      metering: null,
    });

    jest
      .mocked(native.getProgress)
      .mockResolvedValueOnce({ duration: 632, metering: -16 });
    await act(async () => {
      await recorder.resume();
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(state).toMatchObject({
      status: 'recording',
      duration: 632,
      position: 632,
      metering: -16,
    });
    await act(async () => {
      await recorder.reset();
      await jest.advanceTimersByTimeAsync(500);
    });
    expect(native.getProgress).toHaveBeenCalledTimes(1);
    expect(state).toMatchObject({
      status: 'idle',
      duration: 0,
      position: 0,
      metering: null,
      uri: null,
    });
  } finally {
    await act(async () => {
      root.unmount();
    });
    jest.useRealTimers();
  }
});
