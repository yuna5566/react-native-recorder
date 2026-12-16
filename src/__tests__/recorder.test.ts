import { PermissionsAndroid, Platform } from 'react-native';
import { record, stop, stopRecording, pause, resume, reset } from '../index';
import native from '../NativeRNRecorder';
import { getState } from '../state';

jest.mock('../NativeRNRecorder', () => ({
  record: jest.fn(),
  onPreparation: jest.fn(() => ({ remove: jest.fn() })),
  pause: jest.fn(),
  resume: jest.fn(),
  reset: jest.fn(),
  onInterruption: jest.fn(() => ({ remove: jest.fn() })),
  stop: jest.fn(),
}));

const originalOS = Platform.OS;

afterEach(async () => {
  await reset();
  Platform.OS = originalOS;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('denied Android permission prevents capture', async () => {
  Platform.OS = 'android';
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('denied');
  await expect(record()).rejects.toMatchObject({ code: 'E_PERMISSION' });
  expect(native.record).not.toHaveBeenCalled();
});

test('Android starts immediately after permission and skips calibration on resume', async () => {
  Platform.OS = 'android';
  const request = jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue('granted');
  await record();
  expect(request).toHaveBeenCalledWith(
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
  );
  expect(native.record).toHaveBeenCalledTimes(1);
  expect(native.record).toHaveBeenCalledWith();
  expect(getState()).toMatchObject({
    status: 'recording',
    preparationSeconds: 0,
  });
  jest.mocked(native.pause).mockResolvedValueOnce(100);
  await pause();
  await resume();
  expect(getState()).toMatchObject({ status: 'recording', duration: 100 });
  expect(native.onPreparation).not.toHaveBeenCalled();
});

test('iOS delegates permission to the native recorder', async () => {
  Platform.OS = 'ios';
  const request = jest.spyOn(PermissionsAndroid, 'request');
  await record();
  expect(request).not.toHaveBeenCalled();
  expect(native.record).toHaveBeenCalledTimes(1);
  expect(native.record).toHaveBeenCalledWith();
});

test('stop preserves the native file URI', async () => {
  const uri = 'file:///tmp/voice.m4a';
  jest.mocked(native.stop).mockResolvedValueOnce({ uri, duration: 100 });
  await expect(stop()).resolves.toEqual({ uri });
});

test('stop propagates native failures', async () => {
  const error = new Error('No active recording');
  jest.mocked(native.stop).mockRejectedValueOnce(error);
  await expect(stop()).rejects.toBe(error);
});

test('failed finalization clears capture state and permits a new recording', async () => {
  Platform.OS = 'ios';
  await record();
  const failure = Object.assign(new Error('No audio captured'), {
    code: 'E_STOP',
  });
  jest.mocked(native.stop).mockRejectedValueOnce(failure);
  await expect(stopRecording()).rejects.toBe(failure);
  expect(getState()).toMatchObject({
    status: 'idle',
    uri: null,
    duration: 0,
    metering: null,
  });

  await record();
  const clip = {
    uri: 'file:///tmp/retry.m4a',
    duration: (1024 * 1000) / 44100,
  };
  jest.mocked(native.stop).mockResolvedValueOnce(clip);
  await expect(stopRecording()).resolves.toEqual(clip);
  expect(getState()).toMatchObject({ ...clip, status: 'ready' });
});

test('pause freezes the native duration and resume continues the clip', async () => {
  await record();
  jest.mocked(native.pause).mockResolvedValueOnce(245);
  await pause();
  expect(getState()).toMatchObject({
    status: 'recordingPaused',
    isPaused: true,
    isRecording: false,
    duration: 245,
    position: 245,
    metering: null,
  });
  await expect(record()).rejects.toMatchObject({ code: 'E_BUSY' });
  await resume();
  expect(getState()).toMatchObject({
    status: 'recording',
    duration: 245,
    position: 245,
  });
  expect(native.record).toHaveBeenCalledTimes(1);
  expect(native.resume).toHaveBeenCalledTimes(1);
});

test('an interruption can be finalized after a failed resume', async () => {
  await record();
  const interrupted = jest.mocked(native.onInterruption).mock.calls[0]![0];
  interrupted(123);
  expect(getState()).toMatchObject({
    isPaused: true,
    duration: 123,
    metering: null,
  });
  expect(native.resume).not.toHaveBeenCalled();
  jest
    .mocked(native.resume)
    .mockRejectedValueOnce(new Error('Microphone busy'));
  await expect(resume()).rejects.toThrow('Microphone busy');
  expect(getState().isPaused).toBe(true);
  const clip = { uri: 'file:///test.m4a', duration: 123 };
  jest.mocked(native.stop).mockResolvedValueOnce(clip);
  await expect(stopRecording()).resolves.toEqual(clip);
  await reset();
  expect(getState()).toMatchObject({ status: 'idle', uri: null, duration: 0 });
});

test('reset discards unfinished capture and ignores a stale interruption', async () => {
  await record();
  const interrupted = jest.mocked(native.onInterruption).mock.calls[0]![0];
  await reset();
  expect(native.reset).toHaveBeenCalledTimes(1);
  expect(native.stop).not.toHaveBeenCalled();
  expect(getState().status).toBe('idle');
  await record();
  jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
  interrupted(622);
  expect(getState()).toMatchObject({ status: 'recording', position: 0 });
});

test('concurrent commands cannot overwrite the active command', async () => {
  await record();
  jest.mocked(native.pause).mockResolvedValueOnce(10);
  const pending = pause();
  await expect(reset()).rejects.toMatchObject({ code: 'E_BUSY' });
  await pending;
  expect(getState().isPaused).toBe(true);
});

test('an interruption during resume keeps the recorder paused', async () => {
  await record();
  jest.mocked(native.onInterruption).mock.calls[0]![0](20);
  jest.mocked(native.resume).mockImplementationOnce(async () => {
    jest.mocked(native.onInterruption).mock.calls[1]![0](22);
  });
  await resume();
  expect(getState()).toMatchObject({ status: 'recordingPaused', duration: 22 });
});

test('preparation counts down before recording without advancing the clip', async () => {
  await record();
  const tick = jest.mocked(native.onPreparation).mock.calls[0]![0];
  expect(getState()).toMatchObject({
    status: 'preparing',
    isRecording: false,
    preparationSeconds: 2,
    duration: 0,
    position: 0,
    metering: null,
  });
  await expect(record()).rejects.toMatchObject({ code: 'E_BUSY' });
  tick(1);
  expect(getState()).toMatchObject({
    status: 'preparing',
    preparationSeconds: 1,
  });
  tick(0);
  expect(getState()).toMatchObject({
    status: 'recording',
    preparationSeconds: 0,
    isRecording: true,
    duration: 0,
  });
});

test('cancel ignores late preparation events, even during a new take', async () => {
  await record();
  const tick = jest.mocked(native.onPreparation).mock.calls[0]![0];
  await reset();
  tick(1);
  expect(getState().status).toBe('idle');
  await record();
  tick(0);
  expect(getState().preparationSeconds).toBe(2);
});

test('resume finishes interrupted calibration only once', async () => {
  await record();
  jest.mocked(native.onPreparation).mock.calls[0]![0](1);
  jest.mocked(native.onInterruption).mock.calls[0]![0](0);
  await resume();
  expect(getState()).toMatchObject({
    status: 'preparing',
    preparationSeconds: 1,
  });
  jest.mocked(native.onPreparation).mock.calls[1]![0](0);
  jest.mocked(native.pause).mockResolvedValueOnce(120);
  await pause();
  await resume();
  expect(getState()).toMatchObject({ status: 'recording', duration: 120 });
  expect(native.onPreparation).toHaveBeenCalledTimes(2);
});

test('resume accepts a completed countdown when interrupted at the boundary', async () => {
  await record();
  jest.mocked(native.onPreparation).mock.calls[0]![0](1);
  jest.mocked(native.onInterruption).mock.calls[0]![0](0);
  jest.mocked(native.resume).mockImplementationOnce(async () => {
    jest.mocked(native.onPreparation).mock.calls[1]![0](0);
  });
  await resume();
  expect(getState()).toMatchObject({
    status: 'recording',
    preparationSeconds: 0,
    duration: 0,
  });
});
