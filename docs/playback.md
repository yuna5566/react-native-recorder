# Playback

[Documentation](../README.md#documentation) · [Example app](../example/)

After `stopRecording()`, the recorder can play the current take. Mount these controls next to the [recording controls](recording.md). Both components share one recorder.

```tsx
import { Alert, Button, Text, View } from 'react-native';
import { useRecorder, useRecorderState, Waveform } from '@yuna5566/react-native-recorder';

export function PlaybackControls() {
  const recorder = useRecorder();
  const { uri, position, duration, isPlaying } = useRecorderState(recorder);
  if (!uri) return null;

  function run(action: () => Promise<void>) {
    action().catch(error => Alert.alert('Playback', String(error)));
  }

  return (
    <View>
      <Waveform recorder={recorder} preset="compact" />
      <Text>{(position / 1000).toFixed(1)} / {(duration / 1000).toFixed(1)} s</Text>
      <Button title={isPlaying ? 'Pause' : 'Play'}
        onPress={() => run(isPlaying ? recorder.pause : recorder.play)} />
      <Button title="Skip 5 seconds" onPress={() => run(() => recorder.seekTo(position + 5000))} />
      <Button title="Rewind" onPress={() => run(recorder.stopPlayback)} />
    </View>
  );
}
```

- `pause()` keeps the position. Use `play()` or `resume()` to continue.
- `seekTo(ms)` accepts an absolute position in milliseconds and clamps it to the clip. You can also [scrub the waveform](waveforms.md#seeking).
- `stopPlayback()` rewinds. Natural completion leaves the playhead at the end until the next `play()`.

![Focus playback and seeking with simulated audio levels](waveform.gif)
