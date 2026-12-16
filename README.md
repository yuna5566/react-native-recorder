# React Native Recorder

Record, scrub, and play voice notes on iOS and Android. Each take saves to a local `.m4a` file.

| Classic (default) | Compact | Focus |
| :---: | :---: | :---: |
| ![Bars scroll under a fixed playhead](docs/classic.gif) | ![A moving playhead tracks the full clip](docs/compact.gif) | ![New bars grow at the playhead and fade at the edge](docs/recording.gif) |
| **Ribbon** | **Pulse** | **Gradient** |
| ![A filled waveform scrolls under the playhead](docs/ribbon.gif) | ![Layered curves expand and contract with speech](docs/pulse.gif) | ![Three overlapping waves rise with speech and settle during pauses](docs/gradient.gif) |

*Previews use simulated audio levels.* [Watch Focus playback and seeking](docs/waveform.gif)

## Install

Requires React Native **0.82+** with the New Architecture. Until the npm release, use Yarn 4 with SSH access to this private repo.

```sh
yarn add @yuna5566/react-native-recorder@git+ssh://git@github.com/yuna5566/react-native-recorder.git
```

[Configure permissions](docs/permissions.md) and rebuild your app. Expo requires a development build.

## Quick start

```tsx
import { Alert, Button, Text, View } from 'react-native';
import { useRecorder, useRecorderState, Waveform } from '@yuna5566/react-native-recorder';

export function VoiceNote() {
  const recorder = useRecorder();
  const status = useRecorderState(recorder, state => state.status);

  const canRecord = status === 'idle' || status === 'ready';
  const canPlay = status === 'ready' || status === 'playbackPaused';
  const playing = status === 'playing' || status === 'playbackPaused';
  const stop = playing ? recorder.stopPlayback : recorder.stopRecording;

  function run(action: () => Promise<unknown>) {
    action().catch(error => Alert.alert('Recorder', String(error)));
  }

  return (
    <View>
      <Waveform recorder={recorder} preset="focus" />
      {status === 'preparing' ? (
        <Text>Stay quiet for two seconds…</Text>
      ) : (
        <Button
          title={canRecord ? 'Record' : 'Stop'}
          onPress={() => run(canRecord ? recorder.record : stop)}
        />
      )}
      {canPlay && <Button title="Play" onPress={() => run(recorder.play)} />}
    </View>
  );
}
```

`record()` requests microphone access. On iOS, wait for the two-second countdown before speaking. `stopRecording()` returns `{ uri, duration }`. [Save the file](docs/recording.md#keep-the-file) before temporary storage is cleared.

## Documentation

| Guide | What you'll learn |
| --- | --- |
| [Permissions](docs/permissions.md) | Set up Expo, iOS, and Android |
| [Recording](docs/recording.md) | Start, pause, resume, and keep a take |
| [Playback](docs/playback.md) | Play, seek, and rewind |
| [Waveforms](docs/waveforms.md) | Choose a preset, style it, or draw your own |
| [Transcription](docs/transcription.md) | Show live US English captions on device |
| [API reference](docs/api.md) | Look up hooks, commands, props, and types |
| [Troubleshooting](docs/troubleshooting.md) | Resolve permission, recording, and playback errors |

[Try the example app](example/) to compare presets, switch themes, and test transcription.

## License

[MIT](LICENSE)
