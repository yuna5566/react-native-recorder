# React Native Recorder

Record, scrub, and play voice notes on iOS and Android. Each take saves to a local `.m4a` file.

| Recording | Playback and seeking |
| :---: | :---: |
| ![New bars grow as audio reaches the playhead](docs/recording.gif) | ![Recorded bars scroll past the playhead and seek back](docs/waveform.gif) |

*Focus preset with simulated audio levels.*

## Install

Requires React Native **0.82+** with the New Architecture. Until the npm release, use Yarn 4 with SSH access to this private repo.

```sh
yarn add @yuna5566/react-native-recorder@git+ssh://git@github.com/yuna5566/react-native-recorder.git
```

Android includes microphone permission automatically. For iOS, choose your setup below. Rebuild your app after installation.

<details>
<summary>Expo</summary>

Add the plugin to `app.json` and use a development build. Expo Go doesn't include the recorder.

```json
{
  "expo": {
    "plugins": [
      ["@yuna5566/react-native-recorder", { "microphonePermission": "Record voice notes." }]
    ]
  }
}
```

</details>

<details>
<summary>Bare React Native</summary>

Add this to `Info.plist`, then run `cd ios && pod install`.

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Record voice notes when you tap Record.</string>
```

</details>

## Record and play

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

`record()` requests microphone access. On iOS, wait for the two-second countdown before speaking. `stopRecording()` returns `{ uri, duration }`. [Save the file](docs/api.md#keep-the-file) before temporary storage is cleared.

## Waveform presets

Switch between `classic` (default), `compact`, `focus`, `ribbon`, and `pulse` in the [example app](example/) while recording or playing the same clip.

[Compare presets](docs/api.md#waveform) · [Custom waveforms](docs/api.md#custom-waveforms-in-react-native) · [API](docs/api.md#api) · [Troubleshooting](docs/api.md#troubleshooting) · [MIT license](LICENSE)
