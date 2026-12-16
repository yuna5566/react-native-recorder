package com.yuna5566.reactnativerecorder

import android.media.AudioManager
import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import java.io.File
import java.util.concurrent.Executors

class RNRecorderModule(reactContext: ReactApplicationContext) :
  NativeRNRecorderSpec(reactContext) {

  private val audioManager = requireNotNull(reactContext.getSystemService(AudioManager::class.java))
  private val playback = RecorderPlayback(audioManager, ::emitOnPlaybackEnd, ::emitOnInterruption)
  private val worker = Executors.newSingleThreadExecutor()
  private var recorder: PCMRecorder? = null
  private var failure: Exception? = null

  override fun play(uri: String, position: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread { playback.play(uri, position, promise) }
  }

  override fun seekTo(position: Double, promise: Promise) {
    UiThreadUtil.runOnUiThread { playback.seekTo(position, promise) }
  }

  override fun getPlaybackPosition(promise: Promise) {
    UiThreadUtil.runOnUiThread { promise.resolve(playback.position) }
  }

  override fun stopPlayback(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val position = playback.position
      playback.stop()
      promise.resolve(position)
    }
  }

  @Synchronized
  override fun record(promise: Promise) {
    if (recorder != null) {
      promise.reject("E_BUSY", "Recording already active")
      return
    }
    val session = try {
      val file = File.createTempFile("recording-", ".m4a", reactApplicationContext.cacheDir)
      PCMRecorder(file, audioManager, ::emitOnInterruption)
    } catch (error: Exception) {
      promise.reject("E_START", error)
      return
    }
    recorder = session
    failure = null
    worker.execute {
      var started = false
      try {
        session.capture {
          started = true
          promise.resolve(null)
        }
      } catch (error: Exception) {
        session.file.delete()
        synchronized(this) {
          if (started) {
            failure = error
          } else {
            recorder = null
            promise.reject("E_START", error)
          }
        }
      }
    }
  }

  @Synchronized
  override fun pause(promise: Promise) {
    try {
      val duration = recorder?.pause()
      if (duration == null) promise.reject("E_STATE", "Recorder is not recording")
      else promise.resolve(duration)
    } catch (error: Exception) {
      promise.reject("E_PAUSE", error)
    }
  }

  @Synchronized
  override fun resume(promise: Promise) {
    try {
      if (recorder?.resume() == true) promise.resolve(null)
      else promise.reject("E_STATE", "Recorder is not paused")
    } catch (error: Exception) {
      promise.reject("E_RESUME", error)
    }
  }

  @Synchronized
  override fun reset(promise: Promise) {
    WaveformPeaks.current = null
    val session = recorder
    if (session == null) {
      promise.resolve(null)
      return
    }
    session.stop()
    worker.execute {
      synchronized(this) {
        recorder = null
        failure = null
        if (session.file.delete() || !session.file.exists()) promise.resolve(null)
        else promise.reject("E_RESET", "Could not delete unfinished recording")
      }
    }
  }

  @Synchronized
  override fun getProgress(promise: Promise) {
    val session = recorder
    if (session == null || session.stopping) {
      promise.reject("E_IDLE", "No active recording")
      return
    }
    failure?.let {
      promise.reject("E_CAPTURE", it)
      return
    }
    val (duration, metering) = session.progress()
    promise.resolve(Arguments.createMap().apply {
      putDouble("duration", duration)
      putDouble("metering", metering)
    })
  }

  @Synchronized
  override fun stop(promise: Promise) {
    val session = recorder
    if (session == null || session.stopping) {
      promise.reject("E_IDLE", "No active recording")
      return
    }
    session.stop()
    // The worker drains AAC and closes the container before this task runs.
    worker.execute {
      synchronized(this) {
        if (recorder !== session) {
          promise.reject("E_IDLE", "No active recording")
          return@execute
        }
        recorder = null
        val error = failure
        if (error != null) {
          WaveformPeaks.current = null
          promise.reject("E_STOP", error)
        } else {
          promise.resolve(Arguments.createMap().apply {
            putString("uri", Uri.fromFile(session.file).toString())
            putDouble("duration", session.progress().first)
          })
        }
      }
    }
  }

  @Synchronized
  override fun invalidate() {
    WaveformPeaks.current = null
    UiThreadUtil.runOnUiThread { playback.stop() }
    recorder?.let { session ->
      session.stop()
      worker.execute { session.file.delete() }
    }
    recorder = null
    worker.shutdown()
    super.invalidate()
  }

  companion object {
    const val NAME = NativeRNRecorderSpec.NAME
  }
}
