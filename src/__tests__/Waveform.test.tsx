import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Waveform, useRecorder, type Recorder } from '../index';
import native from '../NativeRNRecorder';
import NativeWaveform from '../RNRecorderWaveformNativeComponent';

jest.mock('../RNRecorderWaveformNativeComponent', () => 'RNRecorderWaveform');
jest.mock('../NativeRNRecorder', () => ({
  record: jest.fn(),
  onPreparation: jest.fn(() => ({ remove: jest.fn() })),
  stop: jest.fn(),
  play: jest.fn((_uri, ms) => Promise.resolve(ms)),
  seekTo: jest.fn((ms) => Promise.resolve(ms)),
  stopPlayback: jest.fn(),
  pause: jest.fn(),
  reset: jest.fn(),
  getProgress: jest.fn(),
  getPlaybackPosition: jest.fn(),
  onPlaybackEnd: jest.fn(() => ({ remove: jest.fn() })),
  onInterruption: jest.fn(() => ({ remove: jest.fn() })),
}));

let recorder: Recorder;
let root: ReactTestRenderer;

function Example() {
  recorder = useRecorder();
  return <Waveform recorder={recorder} barWidth={4} activeColor="#143CAF" />;
}

beforeEach(async () => {
  jest.useFakeTimers();
  await act(async () => {
    root = create(<Example />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    await recorder.reset();
  });
  jest.clearAllMocks();
  jest.useRealTimers();
});

const props = () => root.root.findByType(NativeWaveform).props;

test('renders live and paused capture without starting a JS progress timer', async () => {
  expect(props()).toMatchObject({
    preset: 'classic',
    barWidth: 4,
    animated: false,
    rounded: true,
    edgeFadeWidth: 0,
    playheadWidth: 2,
    activeColor: '#143CAF',
    showTimeline: true,
    scrubbable: false,
  });
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
  });
  expect(props()).toMatchObject({ recording: true, scrubbable: false });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(500);
  });
  expect(native.getProgress).not.toHaveBeenCalled();
  jest.mocked(native.pause).mockResolvedValueOnce(500);
  await act(async () => {
    await recorder.pause();
  });
  expect(props()).toMatchObject({
    recording: false,
    scrubbable: false,
    durationMs: 500,
    positionMs: 500,
  });
  await act(async () => {
    await recorder.reset();
  });
  expect(props()).toMatchObject({ positionMs: 0, durationMs: 0 });
});

test('changing bar styles preserves the selected position', async () => {
  jest
    .mocked(native.stop)
    .mockResolvedValueOnce({ uri: 'file:///take.m4a', duration: 2000 });
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
    await recorder.stopRecording();
    await recorder.seekTo(750);
    root.update(
      <Waveform
        recorder={recorder}
        animated
        rounded={false}
        edgeFadeWidth={32}
        playheadWidth={0}
      />
    );
  });
  expect(props()).toMatchObject({
    positionMs: 750,
    animated: true,
    rounded: false,
    edgeFadeWidth: 32,
    playheadWidth: 0,
  });
});

test('switching presets keeps playback and respects explicit overrides', async () => {
  const clip = { uri: 'file:///preview.m4a', duration: 2000 };
  jest.mocked(native.stop).mockResolvedValueOnce(clip);
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
    await recorder.stopRecording();
    await recorder.seekTo(750);
    await recorder.play();
  });
  for (const preset of [
    'compact',
    'ribbon',
    'pulse',
    'gradient',
    'focus',
    'classic',
  ] as const) {
    await act(async () => {
      root.update(<Waveform recorder={recorder} preset={preset} />);
    });
    expect(props()).toMatchObject({
      preset,
      playing: true,
      positionMs: 750,
      showTimeline:
        preset !== 'compact' && preset !== 'pulse' && preset !== 'gradient',
      edgeFadeWidth: preset === 'focus' ? 32 : 0,
    });
  }
  await act(async () => {
    root.update(
      <Waveform
        recorder={recorder}
        preset="focus"
        animated={false}
        edgeFadeWidth={0}
      />
    );
  });
  expect(props()).toMatchObject({
    animated: false,
    edgeFadeWidth: 0,
    barWidth: 4,
    barGap: 3,
  });
  expect(native.play).toHaveBeenCalledTimes(1);
  expect(native.stopPlayback).not.toHaveBeenCalled();
  expect(recorder.getState().uri).toBe(clip.uri);
});

test('native scrubbing selects the next start or seeks the playing clip', async () => {
  const clip = { uri: 'file:///clip.m4a', duration: 4000 };
  jest.mocked(native.stop).mockResolvedValueOnce(clip);
  await act(async () => {
    await recorder.record();
    jest.mocked(native.onPreparation).mock.calls.at(-1)![0](0);
    await recorder.stopRecording();
  });
  expect(props()).toMatchObject({
    durationMs: 4000,
    positionMs: 0,
    scrubbable: true,
  });
  await act(async () => {
    await props().onSeek({ nativeEvent: { position: 1250 } });
  });
  expect(props().positionMs).toBe(1250);
  await act(async () => {
    await recorder.play();
  });
  expect(native.play).toHaveBeenCalledWith(clip.uri, 1250);
  expect(props().playing).toBe(true);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(500);
  });
  expect(native.getPlaybackPosition).not.toHaveBeenCalled();
  await act(async () => {
    await props().onSeek({ nativeEvent: { position: 2700 } });
  });
  expect(native.seekTo).toHaveBeenCalledWith(2700);
  await act(async () => {
    jest.mocked(native.onPlaybackEnd).mock.calls[0]![0](true);
  });
  expect(props()).toMatchObject({ playing: false, positionMs: 4000 });
  await act(async () => {
    root.update(
      <Waveform recorder={recorder} scrubbable={false} showTimeline={false} />
    );
  });
  expect(props()).toMatchObject({ scrubbable: false, showTimeline: false });
});

test('gradient defaults to motion and accepts custom color stops', async () => {
  await act(async () => {
    root.update(<Waveform recorder={recorder} preset="gradient" />);
  });
  expect(props()).toMatchObject({
    animated: true,
    showTimeline: false,
    activeColor: '#4865FF',
    inactiveColor: '#08BFDA',
    playheadColor: '#BD54F4',
  });
  await act(async () => {
    root.update(
      <Waveform
        recorder={recorder}
        preset="gradient"
        animated={false}
        activeColor="#FF4400"
        inactiveColor="#11BBBB"
        playheadColor="#EEEEFF"
      />
    );
  });
  expect(props()).toMatchObject({
    animated: false,
    activeColor: '#FF4400',
    inactiveColor: '#11BBBB',
    playheadColor: '#EEEEFF',
  });
});
