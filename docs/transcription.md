# Live transcription

[Documentation](../README.md#documentation) · [Example app](../example/)

[Configure speech permissions](permissions.md), then mount `<Captions />` alongside your [recording controls](recording.md) before calling `record()`. The hook uses the recorder's audio stream and requests on-device US English recognition. The library doesn't send audio to a cloud transcription service.

```tsx
import { Text } from 'react-native';
import { useRecorder, useTranscription } from '@yuna5566/react-native-recorder';

export function Captions() {
  const recorder = useRecorder();
  const { transcript, interimTranscript, isTranscribing, error } =
    useTranscription(recorder);

  return (
    <>
      {isTranscribing && <Text>Listening…</Text>}
      <Text>{[transcript, interimTranscript].filter(Boolean).join(' ')}</Text>
      {error && <Text>{error}</Text>}
    </>
  );
}
```

To add hints, replace the hook call above. Pass optional phrases before recording to help the recognizer choose between similar words. The device may ignore hints. They never replace words in the returned text.

```ts
const { transcript, interimTranscript, isTranscribing, error } =
  useTranscription(recorder, { phraseHints: ['lives at', 'resides at'] });
```

- **iOS** requires on-device English recognition and speech authorization. Add `NSSpeechRecognitionUsageDescription` to `Info.plist` with a message such as “Show a live transcript of your voice note.” In Expo, set `speechRecognitionPermission` to that message in the recorder plugin options and rebuild.
- **Android 13+** requires a speech service that supports on-device English and streamed audio. The library checks for an installed US English model before capture. If the check fails or takes longer than three seconds, recording proceeds without transcription. Android speech services can ignore the supplied stream and open the microphone themselves. For recordings that must stay within the app, leave the hook unmounted.
- **Punctuation** is requested on Android 13+ and iOS 16+. The recognizer decides where marks belong and may revise them as you speak.

`transcript` contains finalized phrases. `interimTranscript` is provisional and can change. A recognition failure sets `error` without rejecting the recording command. `isTranscribing` is false during preparation and pauses.

Pausing or stopping asks the recognizer to finish. Final text can arrive after `stopRecording()` resolves. Keep the hook mounted to receive it. Resuming starts a new request and keeps finalized text. Resuming immediately can discard pending words. Deleting, resetting, starting a new take, or unmounting the last subscriber clears the transcript.
