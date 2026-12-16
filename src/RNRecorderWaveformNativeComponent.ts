import {
  codegenNativeComponent,
  type CodegenTypes,
  type ColorValue,
  type ViewProps,
} from 'react-native';

interface NativeProps extends ViewProps {
  preset: string;
  activeColor?: ColorValue;
  inactiveColor?: ColorValue;
  playheadColor?: ColorValue;
  barWidth: CodegenTypes.Float;
  barGap: CodegenTypes.Float;
  animated: boolean;
  rounded: boolean;
  edgeFadeWidth: CodegenTypes.Float;
  playheadWidth: CodegenTypes.Float;
  showTimeline: boolean;
  scrubbable: boolean;
  recording: boolean;
  playing: boolean;
  positionMs: CodegenTypes.Double;
  durationMs: CodegenTypes.Double;
  onSeek?: CodegenTypes.DirectEventHandler<
    Readonly<{ position: CodegenTypes.Double }>
  >;
}

export default codegenNativeComponent<NativeProps>('RNRecorderWaveform');
