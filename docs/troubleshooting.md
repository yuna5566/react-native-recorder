# Troubleshooting

[Documentation](../README.md#documentation) · [Example app](../example/)

Check [permissions](permissions.md) first. Catch rejected commands in your event handler.

```ts
import { Alert, Linking } from 'react-native';
import { record } from '@yuna5566/react-native-recorder';

export async function startRecording() {
  try {
    await record();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'E_PERMISSION') {
      Alert.alert('Microphone access needed', 'Allow microphone access to record voice notes.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Settings', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    Alert.alert('Recording failed', String(error));
  }
}
```

| Symptom or code | What to check |
| --- | --- |
| Native module missing | Rebuild the app with the library installed. In Expo, use a development build. |
| `E_PERMISSION` | Explain why recording needs microphone access. Offer to open app settings if permission was denied. |
| `E_BUSY` | Wait for the pending command. Stop playback before starting another take. |
| `E_STATE`, `E_IDLE` | Check `status` and confirm a take exists before using playback controls. |
| `E_START`, `E_PAUSE`, `E_RESUME` | Check microphone availability and audio interruptions. |
| `E_CAPTURE`, `E_STOP` | Capture or finalization failed. Check for an empty take and retry. |
| `E_PLAY`, `E_RESET` | Check the native error message for playback or cleanup failures. |
| `E_DELETE` | The temporary file could not be removed. Retry before resetting or recording again. |
| Missing transcript | Mount [captions](transcription.md) before recording. Check the hook's `error` and on-device US English support. |
| Missing first words on iOS | Wait for `recording` after the two-second calibration. |
