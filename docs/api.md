# API reference

[Documentation](../README.md#documentation) · [Example app](../example/)

Import these exports from `@yuna5566/react-native-recorder`. All times are milliseconds except `preparationSeconds`.

## Hooks

| Hook | Returns |
| --- | --- |
| `useRecorder()` | The shared `Recorder` controller |
| `useRecorderState(recorder, intervalMs?)` | A `RecorderState` snapshot |
| `useRecorderState(recorder, selector, intervalMs?)` | The selected value |
| `useTranscription(recorder, { phraseHints }?)` | [TranscriptionState](#live-transcription) |

## Commands

All calls to `useRecorder()` return the same controller. Only one take can be active. Await each command before issuing another. Overlapping commands reject with `E_BUSY`.

| Method | Behavior |
| --- | --- |
| `record()` | Start from `idle` or `ready`. On iOS the promise can resolve during preparation. |
| `pause()` | Pause capture or playback at the current position. |
| `resume()` | Continue a paused recording or preview. |
| `stopRecording()` | Finish an active or paused take and return `{ uri, duration }`. |
| `play()` | Preview the current take from the saved position. At the end, replay from zero. |
| `seekTo(ms)` | Seek within the clip, clamping to its bounds. Nonfinite values reject with `RangeError`. |
| `stopPlayback()` | Rewind and return to `ready`. Natural completion leaves the playhead at the end. |
| `deleteRecording()` | From `ready`, delete the current temporary file, clear captions and waveform, and return to `idle`. |
| `reset()` | Cancel preparation, discard an unfinished take, or clear the preview. Return to `idle`. |
| `getState()` | Read the latest snapshot synchronously. |
| `subscribe(listener, intervalMs?)` | Listen for changes. Returns an unsubscribe function. Read the snapshot with `getState()`. |

Recording and playback commands return promises and are also named exports. The synchronous methods `getState()` and `subscribe()` are available on the controller only. The standalone `stop()` shorthand returns only `{ uri }`. Use `stopRecording()` for the duration.

## State and metering

Use a selector for controls and a full snapshot for a timer or level meter. Call these hooks inside a component.

```ts
const status = useRecorderState(recorder, state => state.status);
const { position, duration, metering } = useRecorderState(recorder, 100);
```

Status changes arrive immediately. Progress uses one shared poll with the shortest requested interval (default 100 ms). Selectors compare results with `Object.is`.

| State field | Value |
| --- | --- |
| `status` (`RecorderStatus`) | `idle`, `preparing`, `recording`, `recordingPaused`, `ready`, `playing`, or `playbackPaused` |
| `preparationSeconds` | Remaining iOS countdown, otherwise zero |
| `isRecording`, `isPlaying`, `isPaused` | Activity flags. Paused applies to both modes. |
| `duration`, `position` | Milliseconds. Position tracks duration during capture and resets to zero when finalized. |
| `metering` | Peak dBFS since the last poll, or `null` when unavailable |
| `uri` | Local file URL after finalization, otherwise `null` |

## Live transcription

[Mount the hook before recording](transcription.md). The optional `phraseHints` accepts a `readonly string[]`.

| `TranscriptionState` field | Value |
| --- | --- |
| `transcript` | Finalized text |
| `interimTranscript` | Provisional text that may change |
| `isTranscribing` | Whether recognition is active during recording |
| `error` | Recognition error message or `null` |

## Waveform props

`WaveformProps` extends React Native view props except `children`. The table shows [Classic defaults and preset overrides](waveforms.md#presets). Bar styling applies to bar presets.

| Prop | Default | Purpose |
| --- | --- | --- |
| `preset` | `classic` | One of the six [presets](waveforms.md#presets). TypeScript exports `WaveformPreset`. |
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
