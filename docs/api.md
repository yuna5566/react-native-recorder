# Recorder reference

[Getting started](../README.md) · [Example app](../example/src/App.tsx)

## Keep the file

`stopRecording()` finalizes the file and returns its local URI and duration in milliseconds. To keep a take, copy it to persistent storage or upload it before the OS clears temporary files.

```ts
const { uri, duration } = await recorder.stopRecording();
```

Starting another take replaces the current preview. `reset()` discards unfinished audio and clears the waveform. It leaves finalized files on disk. Playback and waveform history are limited to the current take.

## Recording behavior

Keep the app in the foreground. Both platforms capture mono audio at 44.1 kHz and encode AAC at a target of 128 kbps.

- **iOS** measures room noise for two seconds. Stay quiet during `preparing` and start speaking when the status becomes `recording`. The countdown is excluded from the file, timer, and waveform. The recorder requests Apple voice processing and attenuates quiet sounds by up to 12 dB. Whispers may sound softer.
- **Android** starts immediately after permission is granted. It requests native noise suppression where available, filters rumble and steady noise across four frequency bands, and applies up to 3 dB of gain. Results vary by device.
- **Interruptions** can pause recording or playback. Call `resume()` when the microphone or audio output is available again. A recording pause keeps the same file and excludes the paused time.

## Waveform

```tsx
<Waveform
  recorder={recorder}
  preset="focus"
  activeColor="#57E7C4"
  inactiveColor="#889AB9"
  playheadColor="#FFAC80"
  style={{ height: 160, backgroundColor: '#101B30', borderRadius: 18, overflow: 'hidden' }}
/>
```

Change `preset` on the same component while recording or playing. The recorder keeps the clip and position. Colors are independent of the preset. Explicit props override the preset defaults.

| Preset | Appearance and interaction |
| --- | --- |
| `classic` | Scrolling bars under a fixed playhead. One peak every 50 ms. |
| `compact` | Bars fill the available space as you record, then compress. Playback shows the full clip with a moving cursor. |
| `focus` | Bars grow over 150 ms and lift up to 12% during playback. Uses 4-unit bars, 3-unit gaps, and a 32-unit edge fade. |
| `ribbon` | A filled, smoothed outline scrolls under the playhead. |
| `pulse` | Layered curves react to recent loudness. The progress track shows playback position. |

Tap to seek. Drag the timeline under the playhead for Classic, Focus, or Ribbon. For Compact and Pulse, drag directly to a point across the clip. Release to commit the seek. Compact and Pulse hide timestamps by default.

The table below shows Classic defaults. Bar styling applies to bar presets. All drawing runs natively.

| Prop | Default | Purpose |
| --- | --- | --- |
| `preset` | `classic` | One of the five styles above. TypeScript exports `WaveformPreset`. |
| `recorder` | Required | Controller returned by `useRecorder()` |
| `activeColor` | `#3877E8` | Bars before the playhead |
| `inactiveColor` | `#9DAAC0` | Remaining bars and timeline |
| `playheadColor` | `#EF4444` | Center line |
| `barWidth` | `3` | Positive bar width |
| `barGap` | `2` | Nonnegative space between bars |
| `animated` | `false` | Animate bars during recording and playback |
| `rounded` | `true` | Set to `false` for flat bar ends |
| `edgeFadeWidth` | `0` | Width of the fade at each edge, in layout units |
| `playheadWidth` | `2` | Width of the center line. Set to zero to hide it. |
| `showTimeline` | `true` | Show timestamps and ticks |
| `scrubbable` | `true` | Enable seeking after recording stops |
| `style` | `{ height: 160 }` | Set a width if the parent doesn't stretch children |

## Custom waveforms in React Native

Use `<Waveform />` for the [built-in native view](#waveform). To draw your own live bars, read the peak level in dBFS and keep a rolling history of non-null readings while recording.

```ts
const { metering, duration } = useRecorderState(recorder, 50);
```

Use `duration` to track each new reading, even when the level stays the same. The native waveform's peak history isn't exposed to JavaScript yet.

**Proposed API — not available yet**

```ts
const { peaks, progress, duration, position } = useWaveform(recorder, {
  samples: 60,
});
```

This would give you 60 normalized peaks and playback progress (both 0–1), plus duration and position in milliseconds. You could draw bars with React Native views, animate them with Reanimated, or render a continuous waveform with SVG or Skia.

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
