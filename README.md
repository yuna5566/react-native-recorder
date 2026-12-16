# React Native Recorder

Record a voice note, scrub through its waveform, and play it back on iOS or Android. The recorder saves each take as a local `.m4a` file. Audio processing and waveform drawing run in native code.

![Blue waveform bars scroll past a fixed red playhead during playback, then seek back to the start of the preview.](docs/waveform.gif)

*Playback and seeking illustrated with synthetic peaks.*

[Quick start](#quick-start) · [Setup](#setup) · [Waveform](#waveform) · [API](#api) · [Troubleshooting](#troubleshooting)

## Quick start

**Unreleased.** To try the [example app](example/) from this checkout, use the Node version in `.nvmrc` and a [React Native development environment](https://reactnative.dev/docs/set-up-your-environment). Run these commands from the repository root.

```sh
corepack enable
yarn install --immutable
# iOS only
(cd example && bundle install && cd ios && bundle exec pod install)
yarn example start
```

In another terminal, run `yarn example android` or `yarn example ios`. Use a physical device to evaluate microphone quality. Tap **Record**, grant microphone access, wait for **recording**, then speak. Tap **Stop**, drag the waveform to a starting point, and tap **Play**.

## Setup

Requires React Native **0.82+** with the New Architecture. The library uses a TurboModule for audio and a Fabric view for the waveform. Expo is optional. Expo Go doesn't include the native module.

### Install in your app

Until the first release, create a local package from this checkout after installing dependencies. The prepack script builds the library.

```sh
yarn pack --out recorder.tgz
```

From your app directory, install the archive using its actual path.

```sh
npm install /path/to/react-native-recorder/recorder.tgz
```

Both platforms request microphone access on the first `record()` call. Android gets `RECORD_AUDIO` from the library manifest. On iOS, choose one of the following setups.

### Expo Prebuild

Add the optional plugin to your existing `app.json` plugins list, then create a new development build.

```json
{
  "expo": {
    "plugins": [
      [
        "@yuna5566/react-native-recorder",
        { "microphonePermission": "Allow $(PRODUCT_NAME) to record voice notes." }
      ]
    ]
  }
}
```

With just the package name in `plugins`, the plugin keeps an existing iOS description or defaults to “Allow $(PRODUCT_NAME) to record audio.” You can also set `ios.infoPlist.NSMicrophoneUsageDescription` directly and skip the plugin.

### Bare React Native

Add the microphone prompt inside the top-level `<dict>` in your app's `Info.plist`.

```xml
<key>NSMicrophoneUsageDescription</key>
<string>Record voice notes when you tap Record.</string>
```

Run `bundle exec pod install` from your app's `ios` directory. Rebuild the app on each platform after installing the package.

## Record and play a voice note

This component records one take, shows the iOS countdown, and lets you preview or replace the clip. See the [full example](example/src/App.tsx) for pause, resume, and skip controls.

```tsx
import { useState } from 'react';
import { Button, Text, View } from 'react-native';
import {
  useRecorder,
  useRecorderState,
  Waveform,
} from '@yuna5566/react-native-recorder';

export function VoiceNote() {
  const recorder = useRecorder();
  const status = useRecorderState(recorder, state => state.status);
  const seconds = useRecorderState(recorder, state => state.preparationSeconds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  const canRecord = status === 'idle' || status === 'ready';
  const canPlay = status === 'ready' || status === 'playbackPaused';
  const playing = status === 'playing' || status === 'playbackPaused';
  const stop = playing ? recorder.stopPlayback : recorder.stopRecording;

  return (
    <View>
      <Text>{status === 'preparing' ? `Stay quiet for ${seconds}s` : status}</Text>
      <Waveform recorder={recorder} />
      {status === 'preparing' ? (
        <Button title="Cancel" disabled={busy} onPress={() => run(recorder.reset)} />
      ) : canRecord ? (
        <Button title="Record" disabled={busy} onPress={() => run(recorder.record)} />
      ) : (
        <Button title="Stop" disabled={busy} onPress={() => run(stop)} />
      )}
      {canPlay && (
        <Button title="Play" disabled={busy} onPress={() => run(recorder.play)} />
      )}
      {error !== '' && <Text>{error}</Text>}
    </View>
  );
}
```

### Keep the file

`stopRecording()` finalizes the file and returns its local URI and duration in milliseconds. To keep a take, copy it to persistent storage or upload it before the OS clears temporary files.

```ts
const { uri, duration } = await recorder.stopRecording();
```

Starting another take replaces the current preview. `reset()` discards unfinished audio and clears the waveform. It leaves finalized files on disk. Playback and waveform history are limited to the current take.

### Recording behavior

Keep the app in the foreground. Both platforms capture mono audio at 44.1 kHz and encode AAC at a target of 128 kbps.

- **iOS** measures room noise for two seconds. Stay quiet during `preparing` and start speaking when the status becomes `recording`. The countdown is excluded from the file, timer, and waveform. The recorder requests Apple voice processing and attenuates quiet sounds by up to 12 dB. Whispers may sound softer.
- **Android** starts immediately after permission is granted. It requests native noise suppression where available, filters rumble and steady noise across four frequency bands, and applies up to 3 dB of gain. Results vary by device.
- **Interruptions** can pause recording or playback. Call `resume()` when the microphone or audio output is available again. A recording pause keeps the same file and excludes the paused time.

## Waveform

`<Waveform recorder={recorder} />` draws one peak per 50 ms. It reads peak history directly from the current native session, so you can mount it after recording. Tap to seek or drag the timeline beneath the playhead. Dragging previews locally and seeks on release.

| Prop | Default | Purpose |
| --- | --- | --- |
| `recorder` | Required | Controller returned by `useRecorder()` |
| `activeColor` | `#3877E8` | Bars before the playhead |
| `inactiveColor` | `#9DAAC0` | Remaining bars and timeline |
| `playheadColor` | `#EF4444` | Center line |
| `barWidth` | `3` | Positive bar width |
| `barGap` | `2` | Nonnegative space between bars |
| `showTimeline` | `true` | Show timestamps and ticks |
| `scrubbable` | `true` | Enable seeking after recording stops |
| `style` | `{ height: 160 }` | Set a width if the parent doesn't stretch children |

## API

All calls to `useRecorder()` return the same controller. Only one take can be active. Await each command before issuing another. Overlapping commands reject with `E_BUSY`.

| Method | Behavior |
| --- | --- |
| `record()` | Start from `idle` or `ready`. On iOS the promise can resolve during preparation. |
| `pause()` | Pause capture or playback at the current position. |
| `resume()` | Continue a paused recording or preview. |
| `stopRecording()` | Finish an active or paused take and return `{ uri, duration }`. |
| `play()` | Preview the current take from the saved position. At the end, replay from zero. |
| `seekTo(ms)` | Seek within the clip, clamping to its bounds. Nonfinite values throw `RangeError`. |
| `stopPlayback()` | Rewind and return to `ready`. Natural completion leaves the playhead at the end. |
| `reset()` | Cancel preparation, discard an unfinished take, or clear the preview. Return to `idle`. |
| `getState()` | Read the latest snapshot synchronously. |
| `subscribe(listener, intervalMs?)` | Listen for changes. Returns an unsubscribe function. Read the snapshot with `getState()`. |

The commands are also named exports. The standalone `stop()` shorthand returns only `{ uri }`. Use `stopRecording()` for the duration.

### State and metering

Use a selector for controls and a full snapshot for a timer or level meter. Call these hooks inside a component.

```ts
const status = useRecorderState(recorder, state => state.status);
const { position, duration, metering } = useRecorderState(recorder, 100);
```

Status changes arrive immediately. Progress uses one shared poll with the shortest requested interval (default 100 ms). Selectors compare results with `Object.is`.

| State field | Value |
| --- | --- |
| `status` | `idle`, `preparing`, `recording`, `recordingPaused`, `ready`, `playing`, or `playbackPaused` |
| `preparationSeconds` | Remaining iOS countdown, otherwise zero |
| `isRecording`, `isPlaying`, `isPaused` | Activity flags. Paused applies to both modes. |
| `duration`, `position` | Milliseconds. Position tracks duration during capture and resets to zero when finalized. |
| `metering` | Peak dBFS since the last poll, or `null` when unavailable |
| `uri` | Local file URL after finalization, otherwise `null` |

## Troubleshooting

Catch rejected commands and inspect `error.code`.

| Symptom or code | What to check |
| --- | --- |
| Native module missing | Rebuild the app with the library installed. In Expo, use a development build. |
| `E_PERMISSION` | Explain why recording needs microphone access. Offer to open app settings if permission was denied. |
| `E_BUSY` | Wait for the pending command. Stop playback before starting another take. |
| `E_STATE`, `E_IDLE` | Check `status` and confirm a take exists before using playback controls. |
| `E_START`, `E_PAUSE`, `E_RESUME` | Check microphone availability and audio interruptions. |
| `E_CAPTURE`, `E_STOP` | Capture or finalization failed. Check for an empty take and retry. |
| `E_PLAY`, `E_RESET` | Check the native error message for playback or cleanup failures. |

[Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
