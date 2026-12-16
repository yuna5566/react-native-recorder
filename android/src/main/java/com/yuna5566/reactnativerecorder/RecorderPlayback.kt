package com.yuna5566.reactnativerecorder

import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.Promise

internal class RecorderPlayback(
  private val manager: AudioManager,
  private val onEnd: (Boolean) -> Unit,
  private val onInterrupted: (Double) -> Unit
) {
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()
  private var player: MediaPlayer? = null
  private var pending: Promise? = null
  private var started = false
  private var focus: AudioFocusRequest? = null
  private var listener: AudioManager.OnAudioFocusChangeListener? = null

  val position: Double
    get() = player?.currentPosition?.toDouble() ?: 0.0

  @Suppress("DEPRECATION")
  private fun requestFocus(audio: MediaPlayer) {
    val callback = AudioManager.OnAudioFocusChangeListener { change ->
      if (change < 0 && player === audio) {
        val elapsed = position
        stop()
        onInterrupted(elapsed)
      }
    }
    listener = callback
    val result = if (Build.VERSION.SDK_INT >= 26) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(attributes)
        .setOnAudioFocusChangeListener(callback)
        .setWillPauseWhenDucked(true)
        .build()
      focus = request
      manager.requestAudioFocus(request)
    } else {
      manager.requestAudioFocus(callback, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
    check(result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { "Audio focus unavailable" }
  }

  @Suppress("DEPRECATION")
  fun stop() {
    val audio = player ?: return
    player = null
    WaveformPeaks.player = null
    started = false
    audio.release()
    if (Build.VERSION.SDK_INT >= 26) {
      focus?.let { manager.abandonAudioFocusRequest(it) }
      focus = null
    } else {
      listener?.let { manager.abandonAudioFocus(it) }
    }
    listener = null
    pending?.reject("E_PLAY", "Playback stopped before the operation completed")
    pending = null
  }

  private fun fail(error: Exception) {
    val wasPlaying = started
    val operation = pending
    pending = null
    stop()
    operation?.reject("E_PLAY", error)
    if (wasPlaying) onEnd(false)
  }

  fun play(uri: String, start: Double, promise: Promise) {
    pending = promise
    try {
      val audio = MediaPlayer()
      player = audio
      audio.setAudioAttributes(attributes)
      audio.setDataSource(requireNotNull(Uri.parse(uri).path))
      audio.setOnErrorListener { source, what, extra ->
        if (player === source) fail(IllegalStateException("MediaPlayer error $what ($extra)"))
        true
      }
      audio.setOnCompletionListener { source ->
        if (player === source) {
          pending?.resolve(source.duration.toDouble())
          pending = null
          stop()
          onEnd(true)
        }
      }
      audio.setOnPreparedListener { source ->
        if (player === source) {
          if (start > 0) seek(source, start, true) else startPlayer(source)
        }
      }
      audio.prepareAsync()
    } catch (error: Exception) {
      fail(error)
    }
  }

  private fun startPlayer(audio: MediaPlayer) {
    try {
      requestFocus(audio)
      audio.start()
      WaveformPeaks.player = audio
      started = true
      pending?.resolve(position)
      pending = null
    } catch (error: Exception) {
      fail(error)
    }
  }

  fun seekTo(ms: Double, promise: Promise) {
    val audio = player
    if (audio == null) {
      promise.reject("E_STATE", "Playback is not active")
      return
    }
    pending = promise
    seek(audio, ms, false)
  }

  @Suppress("DEPRECATION")
  private fun seek(audio: MediaPlayer, ms: Double, startAfterSeek: Boolean) {
    try {
      val target = ms.toInt().coerceIn(0, maxOf(0, audio.duration - 1))
      audio.setOnSeekCompleteListener { source ->
        if (player !== source) return@setOnSeekCompleteListener
        source.setOnSeekCompleteListener(null)
        if (startAfterSeek) {
          startPlayer(source)
        } else {
          pending?.resolve(position)
          pending = null
        }
      }
      if (Build.VERSION.SDK_INT >= 26) {
        audio.seekTo(target.toLong(), MediaPlayer.SEEK_CLOSEST)
      } else {
        audio.seekTo(target)
      }
    } catch (error: Exception) {
      fail(error)
    }
  }
}
