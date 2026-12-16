import { useState } from 'react';
import {
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  useRecorder,
  useRecorderState,
  Waveform,
  type WaveformPreset,
} from '@yuna5566/react-native-recorder';

const presets: WaveformPreset[] = [
  'classic',
  'compact',
  'focus',
  'ribbon',
  'pulse',
];

export default function App() {
  const recorder = useRecorder();
  const status = useRecorderState(recorder, (state) => state.status);
  const uri = useRecorderState(recorder, (state) => state.uri);
  const seconds = useRecorderState(
    recorder,
    (state) => state.preparationSeconds
  );
  const [preset, setPreset] = useState<WaveformPreset>('focus');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paused = status === 'recordingPaused' || status === 'playbackPaused';
  const capturing = status === 'recording' || status === 'recordingPaused';
  const playing = status === 'playing' || status === 'playbackPaused';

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

  function skip(offset: number) {
    return run(() => recorder.seekTo(recorder.getState().position + offset));
  }

  if (status === 'preparing') {
    return (
      <View style={styles.container}>
        <Text accessibilityLiveRegion="polite">Preparing… {seconds}</Text>
        <Text>Stay quiet while the microphone measures background noise.</Text>
        {error !== '' && <Text>{error}</Text>}
        <Button
          title="Cancel"
          disabled={busy}
          onPress={() => run(recorder.reset)}
        />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text selectable numberOfLines={2} ellipsizeMode="middle">
        {capturing
          ? paused
            ? 'Recording paused'
            : 'Recording…'
          : (uri ?? 'Tap Record to capture a voice note.')}
      </Text>
      {error !== '' && <Text>{error}</Text>}
      <Waveform
        recorder={recorder}
        preset={preset}
        activeColor="#57E7C4"
        inactiveColor="#889AB9"
        playheadColor="#FFAC80"
        style={styles.waveform}
      />
      <View style={styles.presets}>
        {presets.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: preset === name }}
            onPress={() => setPreset(name)}
            style={[styles.option, preset === name && styles.selected]}
          >
            <Text
              style={[styles.label, preset === name && styles.selectedLabel]}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
      {status !== 'idle' && <Timer />}
      {uri && (
        <View style={styles.row}>
          <Button title="−5 s" disabled={busy} onPress={() => skip(-5000)} />
          {!playing && (
            <Button
              title="Play"
              disabled={busy}
              onPress={() => run(recorder.play)}
            />
          )}
          <Button title="+5 s" disabled={busy} onPress={() => skip(5000)} />
        </View>
      )}
      {(capturing || playing) && (
        <Button
          title={paused ? 'Resume' : 'Pause'}
          disabled={busy}
          onPress={() => run(paused ? recorder.resume : recorder.pause)}
        />
      )}
      <Button
        title={capturing || playing ? 'Stop' : 'Record'}
        disabled={busy}
        onPress={() =>
          run(
            playing
              ? recorder.stopPlayback
              : capturing
                ? recorder.stopRecording
                : recorder.record
          )
        }
      />
      {status !== 'idle' && (
        <Button
          title={capturing ? 'Discard' : 'Reset'}
          disabled={busy}
          onPress={() => run(recorder.reset)}
        />
      )}
    </ScrollView>
  );
}

function Timer() {
  const { duration, position, metering, uri } = useRecorderState(
    useRecorder(),
    100
  );
  return (
    <Text>
      {(position / 1000).toFixed(1)} s
      {uri && ' / ' + (duration / 1000).toFixed(1) + ' s'}
      {metering !== null && '  ' + Math.round(metering) + ' dB'}
    </Text>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
    backgroundColor: 'white',
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 4,
  },
  option: {
    paddingHorizontal: 9,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#EEF2F8',
  },
  selected: { backgroundColor: '#101B30' },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#364860',
    textTransform: 'capitalize',
  },
  selectedLabel: { color: '#57E7C4' },
  waveform: {
    width: '100%',
    height: 160,
    backgroundColor: '#101B30',
    borderRadius: 18,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
