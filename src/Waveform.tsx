import { memo, useSyncExternalStore } from 'react';
import type { ColorValue, ViewProps } from 'react-native';
import type { Recorder } from './index';
import NativeWaveform from './RNRecorderWaveformNativeComponent';
import { subscribeTransitions } from './state';

export interface WaveformProps extends Omit<ViewProps, 'children'> {
  recorder: Recorder;
  activeColor?: ColorValue;
  inactiveColor?: ColorValue;
  playheadColor?: ColorValue;
  barWidth?: number;
  barGap?: number;
  showTimeline?: boolean;
  scrubbable?: boolean;
}

const defaultStyle = { height: 160 };

export const Waveform = memo(function RecorderWaveform({
  recorder,
  activeColor = '#3877E8',
  inactiveColor = '#9DAAC0',
  playheadColor = '#EF4444',
  barWidth = 3,
  barGap = 2,
  showTimeline = true,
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
  return (
    <NativeWaveform
      {...props}
      style={[defaultStyle, style]}
      activeColor={activeColor}
      inactiveColor={inactiveColor}
      playheadColor={playheadColor}
      barWidth={barWidth}
      barGap={barGap}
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
