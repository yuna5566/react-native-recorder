# Recorder example

Follow the [development setup](../CONTRIBUTING.md) and [React Native environment guide](https://reactnative.dev/docs/set-up-your-environment). Use a physical device to check microphone quality.

From the repository root, run `yarn example start`. In a second terminal, run `yarn example android` or `yarn example ios`.

## Try the controls

- **Theme** — The app starts in your device theme. Tap the sun or moon to change the screen, waveforms, and sheets together.
- **Waveform** — Tap **Focus** before recording or during playback to compare styles. The picker locks during preparation, recording, and recording pauses. Choose **Gradient** for layered waves that rise with your voice. The idle preview uses simulated peaks.
- **Record** — Tap the microphone and grant access. On iOS, wait for the countdown. Pause and resume with the right button, discard with the trash button, or tap the center square to finish.
- **Transcript** — Tap the transcript to expand it. Lighter text is provisional. The example supplies “lives at” and “resides at” as optional English [phrase hints](../docs/transcription.md).
- **Playback** — Tap play, drag the waveform to seek, or use the five-second skip buttons. **Stop playback** rewinds. **Delete recording** asks for confirmation before removing the current clip and clearing its transcript.

Android debug builds use your local debug key. Android release builds are unsigned and exclude internet permission.

The example uses [TrueSheet](https://github.com/lodev09/react-native-true-sheet) for the preset picker and transcript. TrueSheet, Lucide, SVG, and safe-area support are dependencies of this example only.
