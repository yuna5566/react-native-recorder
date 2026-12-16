import {
  TurboModuleRegistry,
  type CodegenTypes,
  type TurboModule,
} from 'react-native';

export interface Spec extends TurboModule {
  readonly onSpeech: CodegenTypes.EventEmitter<
    Readonly<{
      id: number;
      kind: string;
      text: string;
    }>
  >;
  startTranscription(id: number, hints: string[]): Promise<void>;
  stopTranscription(cancel: boolean): void;
  readonly onInterruption: CodegenTypes.EventEmitter<number>;
  readonly onPreparation: CodegenTypes.EventEmitter<number>;
  readonly onPlaybackEnd: CodegenTypes.EventEmitter<boolean>;
  play(uri: string, position: number): Promise<number>;
  seekTo(position: number): Promise<number>;
  getPlaybackPosition(): Promise<number>;
  stopPlayback(): Promise<number>;
  record(): Promise<void>;
  pause(): Promise<number>;
  resume(): Promise<void>;
  reset(): Promise<void>;
  deleteRecording(): Promise<void>;
  getProgress(): Promise<{ duration: number; metering: number }>;
  stop(): Promise<{ uri: string; duration: number }>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('RNRecorder');
