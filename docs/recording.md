# Recording

[Documentation](../README.md#documentation) · [Example app](../example/)

Set up [permissions](permissions.md) first. Keep the app in the foreground. Use these controls on their own or alongside [playback](playback.md).

```tsx
import { Alert, Button, Text, View } from 'react-native';
import { useRecorder, useRecorderState } from '@yuna5566/react-native-recorder';

export function RecordingControls() {
  const recorder = useRecorder();
  const { status, preparationSeconds } = useRecorderState(recorder);
  const paused = status === 'recordingPaused';

  function run(action: () => Promise<unknown>) {
    action().catch(error => Alert.alert('Recorder', String(error)));
  }

  if (status === 'idle' || status === 'ready') {
    return <Button title="Record" onPress={() => run(recorder.record)} />;
  }
  if (status === 'preparing') {
    return <Text>Stay quiet for {preparationSeconds} seconds…</Text>;
  }
  if (status !== 'recording' && !paused) return null;

  return (
    <View>
      <Button
        title={paused ? 'Resume' : 'Pause'}
        onPress={() => run(paused ? recorder.resume : recorder.pause)}
      />
      <Button title="Stop" onPress={() => run(recorder.stopRecording)} />
      <Button title="Discard" onPress={() => run(recorder.reset)} />
    </View>
  );
}
```

## Keep the file

`stopRecording()` finalizes the file and returns its local URI and duration in milliseconds. In your Stop handler, call it once. To keep a take, copy it to persistent storage or upload it before the OS clears temporary files.

```ts
const { uri, duration } = await recorder.stopRecording();
```

Starting another take replaces the current preview. `reset()` discards unfinished audio and clears the waveform. It leaves finalized files on disk. Playback and waveform history are limited to the current take.

## Delete a take

After the user confirms deletion, call `deleteRecording()` before resetting or starting another take. Stop playback first if necessary.

```ts
if (recorder.getState().status === 'ready') {
  await recorder.deleteRecording();
}
```

This removes the current temporary file and clears the transcript and waveform. Your app manages any copies it saved elsewhere. If deletion fails, the current take remains available for retry.

## Recording behavior

Both platforms capture mono audio at 44.1 kHz and encode AAC at a target of 128 kbps.

- **iOS** measures room noise for two seconds. Stay quiet during `preparing` and start speaking when the status becomes `recording`. The countdown is excluded from the file, timer, and waveform. The recorder requests Apple voice processing and attenuates quiet sounds by up to 12 dB. Whispers may sound softer.
- **Android** starts after permission is granted and any optional speech support check finishes. It requests native noise suppression where available, filters rumble and steady noise across four frequency bands, and applies up to 3 dB of gain. Results vary by device.
- **Interruptions** can pause recording or playback. Call `resume()` when the microphone or audio output is available again. A recording pause keeps the same file and excludes the paused time.
