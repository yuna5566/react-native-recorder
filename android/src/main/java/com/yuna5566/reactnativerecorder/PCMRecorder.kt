package com.yuna5566.reactnativerecorder

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.SystemClock
import java.io.File
import java.nio.ByteOrder
import java.util.concurrent.ForkJoinPool
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.roundToInt

internal const val SAMPLE_RATE = 44100
internal const val FRAME_COUNT = 1024
private const val RECORDING_GAIN = 1.41254f // +3 dB
private const val GAIN_RECOVERY_STEP = (RECORDING_GAIN - 1f) / (SAMPLE_RATE / 10) // 100 ms

internal class PCMRecorder(
  val file: File,
  private val audioManager: AudioManager,
  private val onAudio: (ShortArray, Int) -> Unit,
  private val onInterrupted: (Double) -> Unit
) {
  private val lock = ReentrantLock(true)
  private val wake = lock.newCondition()
  private var microphone: AudioRecord? = null
  private var paused = false
  private var segment = 0
  @Volatile var stopping = false
    private set
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    if (change < 0) interrupt()
  }
  private val recordingCallback = object : AudioManager.AudioRecordingCallback() {
    override fun onRecordingConfigChanged(configs: List<AudioRecordingConfiguration>) {
      if (Build.VERSION.SDK_INT >= 29 && configs.any { it.isClientSilenced }) interrupt()
    }
  }
  private val waveform = WaveformPeaks()
  private var noiseReducer = BackgroundNoiseReducer(SAMPLE_RATE)
  private var frames = 0L
  private var peak = 0
  private var gain = RECORDING_GAIN
  private var track = -1
  private val outputInfo = MediaCodec.BufferInfo()

  @Synchronized
  fun progress(): Pair<Double, Double> {
    val db = if (peak == 0) -160.0 else 20 * log10(peak / 32768.0)
    peak = 0
    return Pair(frames * 1000.0 / SAMPLE_RATE, db)
  }

  @Synchronized
  private fun consume(samples: ShortArray, count: Int) {
    noiseReducer.process(samples, count)
    var inputPeak = 0
    for (i in 0 until count) inputPeak = maxOf(inputPeak, abs(samples[i].toInt()))
    val limit = (Short.MAX_VALUE.toFloat() / maxOf(1, inputPeak)).coerceIn(1f, RECORDING_GAIN)
    for (i in 0 until count) {
      gain = minOf(limit, gain + GAIN_RECOVERY_STEP)
      samples[i] = (samples[i] * gain).roundToInt().toShort()
    }
    onAudio(samples, count)
    peak = maxOf(peak, waveform.append(samples, count))
    frames += count
  }

  @Suppress("DEPRECATION")
  private fun startInput(input: AudioRecord) {
    if (Build.VERSION.SDK_INT < 29) {
      val focus = audioManager.requestAudioFocus(
        focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
      )
      check(focus == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { "Audio focus unavailable" }
    }
    try {
      input.startRecording()
      check(input.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone failed to start" }
    } catch (error: Exception) {
      if (Build.VERSION.SDK_INT < 29) audioManager.abandonAudioFocus(focusListener)
      throw error
    }
  }

  @Suppress("DEPRECATION")
  private fun stopInput(input: AudioRecord) {
    if (input.recordingState != AudioRecord.RECORDSTATE_RECORDING) return
    input.stop()
    if (Build.VERSION.SDK_INT < 29) audioManager.abandonAudioFocus(focusListener)
  }

  private fun interrupt() {
    val duration = pause() ?: return
    onInterrupted(duration)
  }

  fun pause(): Double? = lock.withLock {
    val input = microphone ?: return null
    if (paused || stopping) return null
    stopInput(input)
    noiseReducer = BackgroundNoiseReducer(SAMPLE_RATE)
    paused = true
    segment++
    progress().first
  }

  fun resume(): Boolean = lock.withLock {
    val input = microphone ?: return false
    if (!paused || stopping) return false
    startInput(input)
    paused = false
    wake.signal()
    true
  }

  fun stop() = lock.withLock {
    stopping = true
    microphone?.let { stopInput(it) }
    wake.signal()
  }

  @SuppressLint("MissingPermission")
  fun capture(onStarted: () -> Unit) {
    val channel = AudioFormat.CHANNEL_IN_MONO
    val encoding = AudioFormat.ENCODING_PCM_16BIT
    val minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, channel, encoding)
    check(minimum > 0) { "Unsupported microphone format" }
    val suppressNoise = NoiseSuppressor.isAvailable()
    val source = if (!suppressNoise &&
      audioManager.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED) == "true"
    ) {
      MediaRecorder.AudioSource.UNPROCESSED
    } else {
      MediaRecorder.AudioSource.VOICE_RECOGNITION
    }
    val input = AudioRecord(
      source, SAMPLE_RATE, channel, encoding,
      maxOf(minimum * 2, FRAME_COUNT * 8)
    )
    var suppressor: NoiseSuppressor? = null
    try {
      check(input.state == AudioRecord.STATE_INITIALIZED) { "Microphone unavailable" }
      if (suppressNoise) {
        suppressor = NoiseSuppressor.create(input.audioSessionId)
        suppressor?.setEnabled(true)
      }
      val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, SAMPLE_RATE, 1)
      format.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      format.setInteger(MediaFormat.KEY_BIT_RATE, 128000)
      val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
      try {
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        codec.start()
        val muxer = MediaMuxer(file.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        try {
          if (Build.VERSION.SDK_INT >= 29) {
            input.registerAudioRecordingCallback(ForkJoinPool.commonPool(), recordingCallback)
          }
          try {
            lock.withLock {
              if (stopping) return
              startInput(input)
              microphone = input
              WaveformPeaks.current = waveform
              onStarted()
            }
            encode(input, codec, muxer)
          } finally {
            lock.withLock {
              microphone = null
              if (!paused) stopInput(input)
            }
            if (Build.VERSION.SDK_INT >= 29) input.unregisterAudioRecordingCallback(recordingCallback)
          }
          check(frames > 0 && track >= 0) { "No audio captured" }
          muxer.stop()
        } finally {
          muxer.release()
        }
      } finally {
        codec.release()
      }
    } finally {
      suppressor?.release()
      input.release()
    }
  }

  private fun readSamples(input: AudioRecord, samples: ShortArray, limit: Int): Int {
    while (true) {
      val current = lock.withLock {
        while (paused && !stopping) wake.await()
        if (stopping) return 0
        segment
      }
      // Keep the lock free so pause and stop can unblock a pending read.
      val count = input.read(samples, 0, limit)
      lock.withLock {
        if (stopping) return 0
        if (segment == current) {
          check(count > 0) { "Microphone read failed ($count)" }
          consume(samples, count)
          return count
        }
      }
    }
  }

  private fun encode(input: AudioRecord, codec: MediaCodec, muxer: MediaMuxer) {
    val samples = ShortArray(FRAME_COUNT)
    var sentEnd = false
    var lastActivity = SystemClock.elapsedRealtime()
    while (true) {
      check(SystemClock.elapsedRealtime() - lastActivity < 5000) { "AAC encoder stalled" }
      if (!sentEnd) {
        val index = codec.dequeueInputBuffer(10000)
        if (index >= 0) {
          val timestampUs = frames * 1000000L / SAMPLE_RATE
          val buffer = checkNotNull(codec.getInputBuffer(index)).order(ByteOrder.nativeOrder())
          val count = readSamples(input, samples, minOf(samples.size, buffer.remaining() / 2))
          if (count == 0) {
            codec.queueInputBuffer(index, 0, 0, timestampUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            sentEnd = true
          } else {
            buffer.asShortBuffer().put(samples, 0, count)
            codec.queueInputBuffer(index, 0, count * 2, timestampUs, 0)
          }
          lastActivity = SystemClock.elapsedRealtime()
        }
      }

      while (true) {
        val index = codec.dequeueOutputBuffer(outputInfo, if (sentEnd) 10000L else 0L)
        if (index == MediaCodec.INFO_TRY_AGAIN_LATER) break
        if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          track = muxer.addTrack(codec.outputFormat)
          muxer.start()
        } else if (index >= 0) {
          val config = outputInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
          if (!config && outputInfo.size > 0) {
            muxer.writeSampleData(track, checkNotNull(codec.getOutputBuffer(index)), outputInfo)
          }
          codec.releaseOutputBuffer(index, false)
          if (outputInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
        }
        lastActivity = SystemClock.elapsedRealtime()
      }
    }
  }
}
