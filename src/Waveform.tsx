import { memo, useSyncExternalStore } from 'react';
import type { ColorValue, ViewProps } from 'react-native';
import type { Recorder } from './index';
import NativeWaveform from './RNRecorderWaveformNativeComponent';
import { subscribeTransitions } from './state';

export type WaveformPreset =
  'classic' | 'compact' | 'focus' | 'ribbon' | 'pulse';

export interface WaveformProps extends Omit<ViewProps, 'children'> {
  recorder: Recorder;
  preset?: WaveformPreset;
  activeColor?: ColorValue;
  inactiveColor?: ColorValue;
  playheadColor?: ColorValue;
  barWidth?: number;
  barGap?: number;
  animated?: boolean;
  rounded?: boolean;
  edgeFadeWidth?: number;
  playheadWidth?: number;
  showTimeline?: boolean;
  scrubbable?: boolean;
}

const defaultStyle = { height: 160 };

export const Waveform = memo(function RecorderWaveform({
  recorder,
  preset = 'classic',
  activeColor = '#3877E8',
  inactiveColor = '#9DAAC0',
  playheadColor = '#EF4444',
  barWidth = preset === 'focus' ? 4 : 3,
  barGap = preset === 'focus' ? 3 : 2,
  animated = preset === 'focus' || preset === 'pulse' || preset === 'ribbon',
  rounded = true,
  edgeFadeWidth = preset === 'focus' ? 32 : 0,
  playheadWidth = 2,
  showTimeline = preset !== 'compact' && preset !== 'pulse',
  scrubbable = true,
  style,
  ...props
}: WaveformProps) {
  const state = useSyncExternalStore(subscribeTransitions, recorder.getState);
  if (
    !Number.isFinite(barWidth) ||
    barWidth <= 0 ||
    !Number.isFinite(barGap) ||
    barGap < 0
  ) {
    throw new RangeError('Expected a positive barWidth and nonnegative barGap');
  }
  if (
    ![edgeFadeWidth, playheadWidth].every((n) => Number.isFinite(n) && n >= 0)
  ) {
    throw new RangeError(
      'Expected nonnegative edgeFadeWidth and playheadWidth'
    );
  }
  return (
    <NativeWaveform
      {...props}
      style={[defaultStyle, style]}
      preset={preset}
      activeColor={activeColor}
      inactiveColor={inactiveColor}
      playheadColor={playheadColor}
      barWidth={barWidth}
      barGap={barGap}
      animated={animated}
      rounded={rounded}
      edgeFadeWidth={edgeFadeWidth}
      playheadWidth={playheadWidth}
      showTimeline={showTimeline}
      scrubbable={scrubbable && state.uri !== null}
      recording={state.isRecording}
      playing={state.isPlaying}
      durationMs={state.duration}
      positionMs={state.position}
      onSeek={({ nativeEvent }) => {
        return recorder
          .seekTo(nativeEvent.position)
          .catch((error) => console.warn('Waveform seek failed', error));
      }}
    />
  );
});
