package com.yuna5566.reactnativerecorder

import android.annotation.TargetApi
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.system.Os
import android.system.OsConstants
import java.nio.ByteBuffer
import java.nio.ByteOrder

@TargetApi(33)
internal class SpeechSession(
  private val emit: (String, String) -> Unit
) : RecognitionListener {
  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var reader: ParcelFileDescriptor? = null
  private var writer: ParcelFileDescriptor? = null
  @Volatile private var startWhenCapturing: Runnable? = null
  private val bytes = ByteBuffer.allocate(FRAME_COUNT * 2).order(ByteOrder.LITTLE_ENDIAN)
  private var segmented = false
  private var listening = false
  private val resampler = SpeechResampler()

  private var pending: (() -> Unit)? = null

  fun start(context: Context, hints: ArrayList<String>, ready: () -> Unit) {
    check(SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
      "On-device speech recognition is unavailable."
    }
    val pipe = ParcelFileDescriptor.createPipe()
    reader = pipe[0]
    writer = pipe[1]
    val fd = pipe[1].fileDescriptor
    // A stalled recognizer must never block microphone capture or AAC encoding.
    Os.fcntlInt(fd, OsConstants.F_SETFL, Os.fcntlInt(fd, OsConstants.F_GETFL, 0) or OsConstants.O_NONBLOCK)
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US")
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      if (hints.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, hints)
      putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0])
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
      putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
    }
    val service = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    recognizer = service
    service.setRecognitionListener(this)
    val timeout = Runnable { fail("On-device support check timed out.") }
    main.postDelayed(timeout, 3000)
    service.checkRecognitionSupport(intent, context.mainExecutor, object : RecognitionSupportCallback {
      override fun onSupportResult(support: RecognitionSupport) {
        if (recognizer !== service || pending == null) return
        main.removeCallbacks(timeout)
        if (support.installedOnDeviceLanguages.none { it.equals("en-US", ignoreCase = true) }) {
          fail("On-device US English recognition is unavailable.")
          return
        }
        startWhenCapturing = Runnable {
          if (recognizer === service) {
            try {
              service.startListening(intent)
              listening = true
            } catch (error: RuntimeException) {
              fail("Could not start on-device transcription.")
            }
          }
        }
        pending = null
        ready()
      }

      override fun onError(error: Int) {
        fail("Could not verify on-device transcription support.")
      }
    })
    pending = ready
  }

  @Synchronized
  fun append(input: ShortArray, count: Int) {
    val output = writer ?: return
    startWhenCapturing?.let {
      startWhenCapturing = null
      main.post(it)
    }
    resampler.convert(input, count, bytes)
    if (bytes.position() == 0) return
    try {
      val length = bytes.position()
      check(Os.write(output.fileDescriptor, bytes.array(), 0, length) == length)
    } catch (error: Exception) {
      writer = null
      output.close()
      main.post { fail("Speech service stopped reading the audio stream.") }
    }
  }

  @Synchronized
  fun finish() {
    if (writer == null) return
    writer?.close()
    writer = null
    if (!listening) {
      cancel()
      emit("end", "")
      return
    }
    try {
      recognizer?.stopListening()
    } catch (error: RuntimeException) {
      fail("Could not finish on-device transcription.")
      return
    }
    main.postDelayed({ fail("Speech recognition timed out.") }, 10000)
  }

  fun cancel() {
    main.removeCallbacksAndMessages(null)
    synchronized(this) {
      startWhenCapturing = null
      writer?.close()
      writer = null
    }
    reader?.close()
    reader = null
    recognizer?.destroy()
    recognizer = null
    pending?.invoke()
    pending = null
  }

  private fun send(kind: String, results: Bundle) {
    val text = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
    if (recognizer != null && !text.isNullOrBlank()) emit(kind, text)
  }

  private fun fail(message: String) {
    if (recognizer == null) return
    cancel()
    emit("error", message)
  }

  override fun onPartialResults(partialResults: Bundle) = send("partial", partialResults)

  override fun onSegmentResults(segmentResults: Bundle) {
    segmented = true
    send("final", segmentResults)
  }

  override fun onResults(results: Bundle) {
    if (!segmented) send("final", results)
    onEndOfSegmentedSession()
  }

  override fun onEndOfSegmentedSession() {
    if (recognizer == null) return
    cancel()
    emit("end", "")
  }

  override fun onError(error: Int) {
    fail(when (error) {
      SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> "Download the US English speech model on this device."
      SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> "This device does not support US English recognition."
      SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected."
      else -> "Speech recognition failed (Android error $error)."
    })
  }

  override fun onReadyForSpeech(params: Bundle?) {}
  override fun onBeginningOfSpeech() {}
  override fun onRmsChanged(rmsdB: Float) {}
  override fun onBufferReceived(buffer: ByteArray?) {}
  override fun onEndOfSpeech() {}
  override fun onEvent(eventType: Int, params: Bundle?) {}
}
