# Waveforms

[Documentation](../README.md#documentation) · [Example app](../example/)

[Compare all six GIFs](../README.md). The native view follows the current take. Add this component next to your recording controls.

```tsx
import { useRecorder, Waveform } from '@yuna5566/react-native-recorder';

export function VoiceWaveform() {
  const recorder = useRecorder();
  return (
    <Waveform
      recorder={recorder}
      preset="focus"
      activeColor="#57E7C4"
      inactiveColor="#889AB9"
      playheadColor="#FFAC80"
      style={{ height: 160, backgroundColor: '#101B30', borderRadius: 18, overflow: 'hidden' }}
    />
  );
}
```

## Presets

Change `preset` on the same component while recording or playing. The recorder keeps the clip and position. Explicit props override the preset defaults.

| Preset | Appearance and interaction |
| --- | --- |
| `classic` | Scrolling bars under a fixed playhead. One peak every 50 ms. |
| `compact` | Bars fill the available space as you record, then compress. Playback shows the full clip with a moving cursor. |
| `focus` | Bars grow over 150 ms and lift up to 12% during playback. Uses 4-unit bars, 3-unit gaps, and a 32-unit edge fade. |
| `ribbon` | A filled, smoothed outline scrolls under the playhead. |
| `pulse` | Layered curves react to recent loudness. The progress track shows playback position. |
| `gradient` | Three translucent waves rise with speech and settle during pauses. The bottom track shows playback position. |

For Gradient, `inactiveColor`, `activeColor`, and `playheadColor` set the left, middle, and right color stops. Set `animated={false}` to stop the drift while keeping the response to volume.

```tsx
<Waveform
  recorder={recorder}
  preset="gradient"
  inactiveColor="#08BFDA"
  activeColor="#4865FF"
  playheadColor="#BD54F4"
/>
```

## Seeking

Tap to seek. Drag the timeline under the playhead for Classic, Focus, or Ribbon. For Compact, Pulse, and Gradient, drag directly to a point across the clip. Release to commit the seek. Compact, Pulse, and Gradient hide timestamps by default.

[See all waveform props](api.md#waveform-props). In the [example app](../example/), choose the preset before recording or during playback. The example locks the picker during a take. Tap the sun or moon to change themes.

## Custom waveforms in React Native

Use `metering` to draw a live waveform with React Native views. This component keeps the last 48 peak readings. Native peak history isn't exposed to JavaScript.

```tsx
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRecorder, useRecorderState } from '@yuna5566/react-native-recorder';

export function LiveBars() {
  const recorder = useRecorder();
  const { duration, metering, isRecording } = useRecorderState(recorder, 50);
  const [levels, setLevels] = useState<number[]>([]);

  useEffect(() => {
    if (!duration) setLevels([]);
    else if (isRecording && metering !== null) {
      const level = Math.max(0, Math.min(1, 1 + metering / 60));
      setLevels(previous => [...previous.slice(-47), level]);
    }
  }, [duration, isRecording, metering]);

  return (
    <View style={{ height: 80, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {levels.map((level, index) => (
        <View key={index} style={{ width: 3, height: 2 + level * 78, backgroundColor: '#4865FF' }} />
      ))}
    </View>
  );
}
```
