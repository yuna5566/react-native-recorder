import { useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Lock,
  Mic,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  useRecorder,
  useRecorderState,
  useTranscription,
  Waveform,
  type WaveformPreset,
} from '@yuna5566/react-native-recorder';
import { WaveformPreview } from './WaveformPreview';

const phraseHints = ['lives at', 'resides at'];
const presets: [WaveformPreset, string][] = [
  ['classic', 'Scrolling bars'],
  ['compact', 'Full clip at a glance'],
  ['focus', 'Lifted bars with soft edges'],
  ['ribbon', 'Continuous peaks'],
  ['pulse', 'Voice-reactive curves'],
  ['gradient', 'Flowing layers of light'],
];

const light = {
  page: '#F6F5F2',
  surface: '#FFFFFF',
  ink: '#1D1B27',
  secondary: '#666478',
  line: '#E6E4EB',
  tint: '#EEEAFE',
  wave: '#6445DB',
  gradient: ['#009EBA', '#425BEE', '#AC46DE'],
  inactive: '#88849F',
  cursor: '#EA493A',
  action: '#DB392D',
  onAction: '#FFFFFF',
};
const dark = {
  page: '#101015',
  surface: '#1D1D26',
  ink: '#F7F5FF',
  secondary: '#B1AEC2',
  line: '#31313F',
  tint: '#332C50',
  wave: '#B8A2FF',
  gradient: ['#53E8F4', '#7994FF', '#DB90FF'],
  inactive: '#868299',
  cursor: '#FF826C',
  action: '#FF725F',
  onAction: '#271212',
};
type Palette = typeof light;

function time(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function Clock({ colors }: { colors: Palette }) {
  const { position, duration, uri, metering, isRecording } = useRecorderState(
    useRecorder(),
    100
  );
  return (
    <View style={styles.clock}>
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.time, { color: colors.ink }]}
      >
        {time(position)}
        <Text style={{ color: colors.wave }}>
          .{Math.floor(position / 100) % 10}
        </Text>
      </Text>
      <Text style={[styles.detail, { color: colors.secondary }]}>
        {uri
          ? time(duration) + ' total'
          : isRecording && metering !== null
            ? Math.round(metering) + ' dBFS'
            : 'Mono  ·  44.1 kHz'}
      </Text>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Studio />
    </SafeAreaProvider>
  );
}

function Studio() {
  const recorder = useRecorder();
  const {
    transcript,
    interimTranscript,
    isTranscribing,
    error: speechError,
  } = useTranscription(recorder, { phraseHints });
  const status = useRecorderState(recorder, (s) => s.status);
  const uri = useRecorderState(recorder, (s) => s.uri);
  const seconds = useRecorderState(recorder, (s) => s.preparationSeconds);
  const systemDark = useColorScheme() === 'dark';
  const [override, setOverride] = useState<boolean>();
  const night = override ?? systemDark;
  const c = night ? dark : light;
  const { height } = useWindowDimensions();
  const [preset, setPreset] = useState<WaveformPreset>('focus');
  const [left, middle, right] =
    preset === 'gradient' ? c.gradient : [c.inactive, c.wave, c.cursor];
  const [busy, setBusy] = useState(false);
  const stylesSheet = useRef<TrueSheet>(null);
  const transcriptSheet = useRef<TrueSheet>(null);
  const idle = status === 'idle';
  const preparing = status === 'preparing';
  const capturing = status === 'recording' || status === 'recordingPaused';
  const presetLocked = preparing || capturing || (idle && busy);
  const playing = status === 'playing';
  const paused = status === 'recordingPaused' || status === 'playbackPaused';
  const label = {
    idle: 'Ready to record',
    preparing: 'Preparing',
    recording: 'Recording',
    recordingPaused: 'On pause',
    ready: 'Recording ready',
    playing: 'Playing',
    playbackPaused: 'Playback paused',
  }[status];
  const ink = { color: c.ink };
  const muted = { color: c.secondary };
  const surface = { backgroundColor: c.surface, borderColor: c.line };
  const mainLabel = idle
    ? 'Record'
    : preparing
      ? 'Cancel'
      : capturing
        ? 'Stop recording'
        : playing
          ? 'Pause'
          : paused
            ? 'Resume'
            : 'Play';
  const mainAction = idle
    ? recorder.record
    : preparing
      ? recorder.reset
      : capturing
        ? recorder.stopRecording
        : playing
          ? recorder.pause
          : recorder.play;
  const MainIcon = idle
    ? Mic
    : preparing
      ? X
      : capturing
        ? Square
        : playing
          ? Pause
          : Play;
  const primaryColor = uri ? c.wave : c.action;
  const primaryInk = uri ? c.page : c.onAction;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert('Recorder', String(error));
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    Alert.alert(
      'Discard this recording?',
      uri
        ? 'This recording and transcript will be deleted.'
        : 'This unfinished take will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => run(uri ? recorder.deleteRecording : recorder.reset),
        },
      ]
    );
  }

  function skip(ms: number) {
    return run(() => recorder.seekTo(recorder.getState().position + ms));
  }

  const words = (
    <>
      {transcript}
      <Text style={muted}>
        {transcript && interimTranscript ? ' ' : ''}
        {interimTranscript}
      </Text>
    </>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.page }]}>
      <StatusBar barStyle={night ? 'light-content' : 'dark-content'} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <AudioLines color={c.wave} size={28} strokeWidth={2.6} />
          <Text style={[styles.brand, ink]}>Recorder</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={night ? 'Use light mode' : 'Use dark mode'}
            onPress={() => setOverride(!night)}
            style={({ pressed }) => [
              styles.round,
              surface,
              pressed && styles.pressed,
            ]}
          >
            {night ? (
              <Sun size={21} color={c.ink} />
            ) : (
              <Moon size={21} color={c.ink} />
            )}
          </Pressable>
        </View>

        <View style={styles.readout}>
          <View style={styles.row} accessibilityLiveRegion="polite">
            <View
              style={[
                styles.dot,
                { backgroundColor: status === 'recording' ? c.action : c.wave },
              ]}
            />
            <Text style={[styles.status, muted]}>{label}</Text>
          </View>
          {preparing ? (
            <View style={styles.clock}>
              <Text style={[styles.time, { color: c.wave }]}>{seconds}</Text>
              <Text style={[styles.detail, muted]}>
                Stay quiet while we measure room noise
              </Text>
            </View>
          ) : (
            <Clock colors={c} />
          )}
        </View>

        <View style={[styles.panel, surface]}>
          <View style={styles.panelHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={'Waveform style, ' + preset}
              accessibilityState={{ disabled: presetLocked }}
              disabled={presetLocked}
              onPress={() => stylesSheet.current?.present()}
              style={({ pressed }) => [
                styles.row,
                styles.selector,
                pressed && styles.pressed,
              ]}
            >
              <AudioLines size={17} color={c.wave} />
              <Text style={[styles.title, ink, styles.capitalize]}>
                {preset}
              </Text>
              {presetLocked ? (
                <Lock size={14} color={c.secondary} />
              ) : (
                <ChevronDown size={16} color={c.secondary} />
              )}
            </Pressable>
            <Text style={[styles.micro, muted]}>
              {idle || preparing ? 'PREVIEW' : uri ? 'M4A' : 'LIVE INPUT'}
            </Text>
          </View>
          <View
            style={{ height: Math.min(186, Math.max(114, height * 0.195)) }}
          >
            {idle || preparing ? (
              <View style={styles.preview}>
                <WaveformPreview
                  preset={preset}
                  color={c.wave}
                  gradient={c.gradient}
                />
              </View>
            ) : (
              <Waveform
                recorder={recorder}
                preset={preset}
                activeColor={middle}
                inactiveColor={left}
                playheadColor={right}
                style={styles.waveform}
              />
            )}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open transcript"
          onPress={() => transcriptSheet.current?.present()}
          style={({ pressed }) => [
            styles.transcript,
            surface,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.row}>
            <FileText color={c.wave} size={18} />
            <Text style={[styles.title, ink, styles.flex]}>Transcript</Text>
            <Text style={[styles.detail, muted]}>
              {isTranscribing ? 'Listening' : 'English'}
            </Text>
            <ChevronRight color={c.secondary} size={17} />
          </View>
          <Text
            numberOfLines={2}
            ellipsizeMode="head"
            style={[styles.snippet, transcript ? ink : muted]}
          >
            {transcript || interimTranscript
              ? words
              : speechError ||
                (isTranscribing
                  ? 'Listening for speech…'
                  : 'Your words will appear here.')}
          </Text>
        </Pressable>

        <View style={styles.transport}>
          <View style={styles.controls}>
            {capturing && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Discard recording"
                disabled={busy}
                onPress={discard}
                style={({ pressed }) => [
                  styles.side,
                  surface,
                  pressed && styles.pressed,
                ]}
              >
                <Trash2 color={c.ink} size={22} />
              </Pressable>
            )}
            {!!uri && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back five seconds"
                disabled={busy}
                onPress={() => skip(-5000)}
                style={({ pressed }) => [
                  styles.side,
                  surface,
                  pressed && styles.pressed,
                ]}
              >
                <RotateCcw size={26} color={c.ink} />
                <Text style={[styles.five, ink]}>5</Text>
              </Pressable>
            )}
            <Pressable
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={mainLabel}
              onPress={() => run(mainAction)}
              style={({ pressed }) => [
                styles.ring,
                { borderColor: primaryColor },
                (pressed || busy) && styles.pressed,
              ]}
            >
              <View style={[styles.primary, { backgroundColor: primaryColor }]}>
                <MainIcon
                  size={32}
                  color={primaryInk}
                  fill={idle || preparing ? 'none' : primaryInk}
                  strokeWidth={2}
                />
              </View>
            </Pressable>
            {capturing && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  paused ? 'Resume recording' : 'Pause recording'
                }
                disabled={busy}
                onPress={() => run(paused ? recorder.resume : recorder.pause)}
                style={({ pressed }) => [
                  styles.side,
                  surface,
                  pressed && styles.pressed,
                ]}
              >
                {paused ? (
                  <Play size={22} color={c.ink} fill={c.ink} />
                ) : (
                  <Pause size={22} color={c.ink} fill={c.ink} />
                )}
              </Pressable>
            )}
            {!!uri && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Forward five seconds"
                disabled={busy}
                onPress={() => skip(5000)}
                style={({ pressed }) => [
                  styles.side,
                  surface,
                  pressed && styles.pressed,
                ]}
              >
                <RotateCw size={26} color={c.ink} />
                <Text style={[styles.five, ink]}>5</Text>
              </Pressable>
            )}
          </View>
          {uri ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() =>
                status === 'ready' ? discard() : run(recorder.stopPlayback)
              }
              style={({ pressed }) => [
                styles.row,
                styles.secondaryAction,
                pressed && styles.pressed,
              ]}
            >
              {status === 'ready' ? (
                <Trash2 color={c.wave} size={18} />
              ) : (
                <Square size={14} color={c.wave} />
              )}
              <Text style={[styles.title, { color: c.wave }]}>
                {status === 'ready' ? 'Delete recording' : 'Stop playback'}
              </Text>
            </Pressable>
          ) : (
            <Text style={[styles.caption, muted]}>{mainLabel}</Text>
          )}
        </View>
      </ScrollView>

      <TrueSheet
        ref={stylesSheet}
        detents={['auto']}
        cornerRadius={30}
        backgroundColor={c.surface}
      >
        <View style={styles.sheet}>
          <Text style={[styles.sheetTitle, ink]}>Waveform style</Text>
          {presets.map(([name, description]) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              disabled={presetLocked}
              accessibilityState={{
                selected: name === preset,
                disabled: presetLocked,
              }}
              onPress={() => {
                setPreset(name);
                stylesSheet.current?.dismiss();
              }}
              style={({ pressed }) => [
                styles.choice,
                { backgroundColor: name === preset ? c.tint : c.surface },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.thumbnail}>
                <WaveformPreview
                  preset={name}
                  color={c.wave}
                  gradient={c.gradient}
                />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.title, styles.capitalize, ink]}>
                  {name}
                </Text>
                <Text style={[styles.description, muted]}>{description}</Text>
              </View>
              {name === preset && <Check size={21} color={c.wave} />}
            </Pressable>
          ))}
        </View>
      </TrueSheet>
      <TrueSheet
        ref={transcriptSheet}
        detents={[0.62, 0.92]}
        scrollable
        cornerRadius={30}
        backgroundColor={c.surface}
        header={
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, styles.flex, ink]}>
              Transcript
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close transcript"
              onPress={() => transcriptSheet.current?.dismiss()}
              style={[
                styles.round,
                { backgroundColor: c.page, borderColor: c.line },
              ]}
            >
              <X size={20} color={c.ink} />
            </Pressable>
          </View>
        }
      >
        <ScrollView
          nestedScrollEnabled
          contentContainerStyle={styles.sheetBody}
        >
          <Text selectable style={[styles.words, ink]}>
            {transcript || interimTranscript
              ? words
              : isTranscribing
                ? 'Listening for speech…'
                : speechError
                  ? ''
                  : 'Record a voice note to see its English transcript.'}
          </Text>
          {speechError && (
            <Text style={[styles.snippet, muted]}>{speechError}</Text>
          )}
        </ScrollView>
      </TrueSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brand: { flex: 1, fontSize: 24, letterSpacing: -0.9, fontWeight: '700' },
  round: {
    height: 44,
    width: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  pressed: { opacity: 0.68, transform: [{ scale: 0.97 }] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  readout: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  status: { fontWeight: '600', fontSize: 14, letterSpacing: 0.2 },
  clock: { alignSelf: 'stretch', alignItems: 'center' },
  time: {
    fontSize: 76,
    letterSpacing: -3.2,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    paddingVertical: 3,
    includeFontPadding: false,
  },
  detail: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  panel: {
    borderRadius: 26,
    borderWidth: 1,
    paddingBottom: 15,
    overflow: 'hidden',
  },
  panelHeader: {
    paddingRight: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 5,
  },
  selector: { paddingHorizontal: 18, minHeight: 48 },
  micro: { fontSize: 10, letterSpacing: 1.4, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '600', letterSpacing: -0.25 },
  capitalize: { textTransform: 'capitalize' },
  preview: { flex: 1, paddingHorizontal: 18, paddingVertical: 8 },
  waveform: { width: '100%', height: '100%' },
  transcript: {
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    gap: 8,
    minHeight: 98,
  },
  snippet: { fontSize: 15, lineHeight: 22 },
  transport: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 10,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 30,
  },
  side: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  five: { position: 'absolute', fontWeight: '700', fontSize: 11, top: 20 },
  ring: { borderRadius: 46, padding: 5, borderWidth: 1.5 },
  primary: {
    height: 76,
    width: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: { fontWeight: '600', fontSize: 14, paddingVertical: 4 },
  secondaryAction: { minHeight: 44, paddingHorizontal: 16 },
  sheet: { paddingTop: 28, paddingHorizontal: 16, paddingBottom: 22, gap: 4 },
  sheetTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.75,
    padding: 10,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 17,
    paddingHorizontal: 14,
    minHeight: 68,
    paddingVertical: 10,
  },
  thumbnail: { width: 76, height: 34 },
  description: { fontSize: 13, marginTop: 3 },
  sheetHeader: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 24,
    alignItems: 'center',
  },
  sheetBody: { padding: 26, paddingTop: 12 },
  words: { fontSize: 21, lineHeight: 32 },
});
