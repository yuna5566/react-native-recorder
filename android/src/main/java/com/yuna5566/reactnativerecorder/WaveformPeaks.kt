package com.yuna5566.reactnativerecorder

import android.media.MediaPlayer
import kotlin.math.abs

internal class WaveformPeaks {
  private var levels = FloatArray(256)
  private var frames = 0L
  private var size = 0
  private var overview = FloatArray(0)
  private var overviewSize = 0

  val duration: Double
    @Synchronized get() = frames * 50.0 / FRAMES_PER_BAR

  @Synchronized
  fun append(samples: ShortArray, count: Int): Int {
    var peak = 0
    var offset = 0
    while (offset < count) {
      val used = (frames % FRAMES_PER_BAR).toInt()
      if (used == 0) {
        if (size == levels.size) levels = levels.copyOf(size * 2)
        size++
      }
      val length = minOf(FRAMES_PER_BAR - used, count - offset)
      var level = 0
      for (i in offset until offset + length) level = maxOf(level, abs(samples[i].toInt()))
      levels[size - 1] = maxOf(levels[size - 1], level / 32768f)
      peak = maxOf(peak, level)
      offset += length
      frames += length
    }
    return peak
  }

  @Synchronized
  fun compact(destination: FloatArray): Int {
    val count = minOf(size, destination.size)
    if (count == 0) return 0
    if (overviewSize != size || overview.size != count) {
      if (overview.size != count) overview = FloatArray(count)
      for (i in 0 until count) {
        var peak = 0f
        for (j in (i.toLong() * size / count).toInt() until ((i + 1L) * size / count).toInt()) peak = maxOf(peak, levels[j])
        overview[i] = peak
      }
      overviewSize = size
    }
    overview.copyInto(destination)
    destination[count - 1] = maxOf(destination[count - 1], levels[size - 1])
    return count
  }

  @Synchronized
  fun visible(first: Int, destination: FloatArray): Int {
    val length = minOf(size - first, destination.size)
    if (length <= 0) return 0
    levels.copyInto(destination, 0, first, first + length)
    return length
  }

  companion object {
    private const val FRAMES_PER_BAR = 2205
    @Volatile var current: WaveformPeaks? = null
    var player: MediaPlayer? = null
  }
}
