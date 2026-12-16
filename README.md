# React Native Recorder

Native voice recording and playback for iOS and Android.

| Recording | Playback and seeking |
| :---: | :---: |
| ![New bars grow as audio reaches the playhead](docs/recording.gif) | ![Recorded bars scroll past the playhead and seek back](docs/waveform.gif) |

*Both previews use simulated audio levels.*

## Features

- Record, pause, and resume voice notes
- Preview recordings and scrub through a live waveform
- Track duration, playback position, and microphone levels
- Save AAC audio as a local `.m4a` file

## Installation

Requires React Native **0.82+** with the New Architecture. Until the npm release, install from GitHub with Yarn 4 and SSH access to this private repository.

```sh
yarn add @yuna5566/react-native-recorder@git+ssh://git@github.com/yuna5566/react-native-recorder.git
```

Android includes the microphone permission automatically. On iOS, choose the setup for your app. Rebuild your app after installation.

### Expo

Add the plugin to `app.json` and use a development build. Expo Go doesn't include the recorder.

```json
{
  "expo": {
    "plugins": ["@yuna5566/react-native-recorder"]
  }
}
```

To customize the iOS prompt, replace the plugin name with `["@yuna5566/react-native-recorder", { "microphonePermission": "Record voice notes." }]`.

### Bare React Native

Add this to your iOS `Info.plist`, then run `cd ios && pod install`.

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Record voice notes when you tap Record.</string>
```

## Usage

```tsx
import { Alert, Button, Text, View } from 'react-native';
import {
  useRecorder,
  useRecorderState,
  Waveform,
} from '@yuna5566/react-native-recorder';

export function VoiceNote() {
  const recorder = useRecorder();
  const { status, uri } = useRecorderState(recorder);

  const canRecord = status === 'idle' || status === 'ready';
  const capturing = status === 'recording' || status === 'recordingPaused';
  const playback = status === 'playing' ? recorder.stopPlayback : recorder.play;

  function run(action: () => Promise<unknown>) {
    action().catch(error => Alert.alert('Recorder', String(error)));
  }

  return (
    <View>
      <Waveform recorder={recorder} />
      {status === 'preparing' && <Text>Stay quiet for two seconds…</Text>}
      {canRecord && <Button title="Record" onPress={() => run(recorder.record)} />}
      {capturing && <Button title="Stop" onPress={() => run(recorder.stopRecording)} />}
      {uri && (
        <Button title={status === 'playing' ? 'Stop' : 'Play'} onPress={() => run(playback)} />
      )}
    </View>
  );
}
```

`record()` requests microphone access. On iOS, wait for the two-second countdown before speaking. `stopRecording()` returns `{ uri, duration }`. Copy the temporary file to permanent storage if you want to keep it.

## Documentation

[Example app](example/src/App.tsx) · [API](docs/api.md#api) · [Waveform](docs/api.md#waveform) · [Troubleshooting](docs/api.md#troubleshooting)

[Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
