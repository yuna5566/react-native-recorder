import {
  record,
  stopRecording,
  deleteRecording,
  play,
  stopPlayback,
  pause,
  resume,
  reset,
  seekTo,
} from '../index';
import native from '../NativeRNRecorder';
import { getState, subscribe } from '../state';

jest.mock('../NativeRNRecorder', () => ({
  record: jest.fn(),
  onPreparation: jest.fn(() => ({ remove: jest.fn() })),
  stop: jest.fn(),
  play: jest.fn((_uri, ms) => Promise.resolve(ms)),
  seekTo: jest.fn((ms) => Promise.resolve(ms)),
  stopPlayback: jest.fn(),
  getPlaybackPosition: jest.fn(),
  reset: jest.fn(),
  deleteRecording: jest.fn(),
  onPlaybackEnd: jest.fn(() => ({ remove: jest.fn() })),
  onInterruption: jest.fn(() => ({ remove: jest.fn() })),
}));

const clip = { uri: 'file:///tmp/voice.m4a', duration: 7300 };

beforeEach(async () => {
  await record();
  jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
  jest.mocked(native.stop).mockResolvedValueOnce(clip);
  await stopRecording();
});

afterEach(async () => {
  await reset();
  jest.clearAllMocks();
});

test('ready and paused seeks determine the next native start', async () => {
  await seekTo(1500);
  expect(native.seekTo).not.toHaveBeenCalled();
  await play();
  expect(native.play).toHaveBeenCalledWith(clip.uri, 1500);
  jest.mocked(native.stopPlayback).mockResolvedValueOnce(2134);
  await pause();
  expect(getState()).toMatchObject({
    ...clip,
    status: 'playbackPaused',
    isPaused: true,
    position: 2134,
  });
  await seekTo(3000);
  await resume();
  expect(native.play).toHaveBeenLastCalledWith(clip.uri, 3000);
  expect(getState()).toMatchObject({
    ...clip,
    isPlaying: true,
    position: 3000,
  });
  await stopPlayback();
  expect(getState()).toMatchObject({ ...clip, status: 'ready', position: 0 });
});

test('seeks clamp to the recording and replay starts at zero', async () => {
  await play();
  await seekTo(-800);
  expect(native.seekTo).toHaveBeenCalledWith(0);
  await seekTo(clip.duration + 200);
  expect(native.seekTo).toHaveBeenCalledTimes(1);
  expect(getState()).toMatchObject({
    ...clip,
    status: 'ready',
    position: clip.duration,
  });
  await play();
  expect(native.play).toHaveBeenLastCalledWith(clip.uri, 0);
  await expect(seekTo(NaN)).rejects.toThrow(RangeError);
});

test('natural completion and stale callbacks do not restart a clip', async () => {
  await play();
  const ended = jest.mocked(native.onPlaybackEnd).mock.calls[0]![0];
  ended(true);
  expect(getState()).toMatchObject({
    status: 'ready',
    position: clip.duration,
  });
  expect(native.play).toHaveBeenCalledTimes(1);
  await play();
  ended(true);
  expect(getState()).toMatchObject({ status: 'playing', position: 0 });
  await reset();
  jest.mocked(native.onPlaybackEnd).mock.calls[1]![0](true);
  expect(getState()).toMatchObject({ status: 'idle', uri: null, position: 0 });
});

test('focus loss pauses playback at the interrupted position', async () => {
  await play();
  const interrupt = jest.mocked(native.onInterruption).mock.calls.at(-1)![0];
  interrupt(4300);
  expect(getState()).toMatchObject({
    ...clip,
    status: 'playbackPaused',
    position: 4300,
  });
  await resume();
  expect(native.play).toHaveBeenLastCalledWith(clip.uri, 4300);
});

test('invalid playback does not disturb capture and vice versa', async () => {
  await play();
  await expect(record()).rejects.toMatchObject({ code: 'E_BUSY' });
  await expect(stopRecording()).rejects.toMatchObject({ code: 'E_IDLE' });
  expect(getState().isPlaying).toBe(true);
  await stopPlayback();
  await record();
  jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
  await expect(play()).rejects.toMatchObject({ code: 'E_STATE' });
  await expect(seekTo(200)).rejects.toMatchObject({ code: 'E_STATE' });
  expect(getState().isRecording).toBe(true);
});

test('late position reads do not undo seeks, and polling stops on pause', async () => {
  jest.useFakeTimers();
  const unsubscribe = subscribe(jest.fn(), 100);
  try {
    await play();
    jest.mocked(native.getPlaybackPosition).mockResolvedValueOnce(100);
    await jest.advanceTimersByTimeAsync(100);
    expect(getState()).toMatchObject({
      ...clip,
      position: 100,
      metering: null,
    });
    let resolve!: (position: number) => void;
    jest.mocked(native.getPlaybackPosition).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      })
    );
    await jest.advanceTimersByTimeAsync(100);
    await seekTo(4400);
    resolve(200);
    await Promise.resolve();
    expect(getState().position).toBe(4400);
    jest.mocked(native.stopPlayback).mockResolvedValueOnce(4405);
    await pause();
    await jest.advanceTimersByTimeAsync(1000);
    expect(native.getPlaybackPosition).toHaveBeenCalledTimes(2);
    expect(getState().position).toBe(4405);
  } finally {
    unsubscribe();
    jest.useRealTimers();
  }
});

test('a failed start preserves the clip for another attempt', async () => {
  await seekTo(2700);
  jest.mocked(native.play).mockRejectedValueOnce(new Error('No audio focus'));
  await expect(play()).rejects.toThrow('No audio focus');
  expect(getState()).toMatchObject({
    ...clip,
    status: 'ready',
    position: 2700,
  });
  await play();
  expect(native.play).toHaveBeenLastCalledWith(clip.uri, 2700);
  expect(getState().isPlaying).toBe(true);
});

test('only deletes the current finalized take after playback stops', async () => {
  await play();
  await expect(deleteRecording()).rejects.toMatchObject({ code: 'E_STATE' });
  expect(native.deleteRecording).not.toHaveBeenCalled();
  await stopPlayback();
  await deleteRecording();
  expect(native.deleteRecording).toHaveBeenCalledWith();
  expect(getState()).toMatchObject({ status: 'idle', uri: null, duration: 0 });
  await expect(deleteRecording()).rejects.toMatchObject({ code: 'E_STATE' });
  expect(native.deleteRecording).toHaveBeenCalledTimes(1);
});

test('failed deletion keeps the take available for retry', async () => {
  jest
    .mocked(native.deleteRecording)
    .mockRejectedValueOnce(new Error('Failed'));
  await expect(deleteRecording()).rejects.toThrow('Failed');
  expect(getState()).toMatchObject({ ...clip, status: 'ready' });
  await deleteRecording();
  expect(getState().uri).toBeNull();
});
