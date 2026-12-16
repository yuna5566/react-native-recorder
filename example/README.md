# Recorder example

Follow the [development setup](../CONTRIBUTING.md) and the [React Native environment guide](https://reactnative.dev/docs/set-up-your-environment). Use a device with a microphone.

From the repository root, start Metro with `yarn example start`. In another terminal, run `yarn example android` or `yarn example ios`.

Tap **Record**, grant microphone access, speak for a few seconds and tap **Pause**. Check that the timer freezes. Tap **Resume**, speak again and tap **Stop**. The app displays the local file URL. Each recording gets its own temporary file.

Check that the waveform follows your voice and freezes when paused. Tap the waveform to choose a starting position or drag it beneath the red playhead. Tap **Play** to preview the clip. Use **−5 s** or **+5 s** to seek, then **Pause** and **Resume**. Let playback finish and tap **Play** again to replay from the start. **Stop** rewinds the clip.

Use **Discard** to abandon an active or paused take. **Reset** clears a finished take from the screen and preserves its file.
