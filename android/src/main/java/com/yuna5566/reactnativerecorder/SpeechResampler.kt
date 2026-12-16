package com.yuna5566.reactnativerecorder

import java.nio.ByteBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

internal class SpeechResampler {
  private val history = ShortArray(48)
  private var next = 0
  private var phase = 0

  // 44.1 kHz to 16 kHz repeats after 441 input samples and 160 output samples.
  private val filters = Array(160) { p ->
    val taps = DoubleArray(history.size) { i ->
      val x = i - 23.0 - p / 160.0
      val cutoff = 2.0 * 6800 / SAMPLE_RATE
      val sinc = if (x == 0.0) cutoff else sin(PI * cutoff * x) / (PI * x)
      sinc * (0.5 - 0.5 * cos(2 * PI * i / history.lastIndex))
    }
    val sum = taps.sum()
    FloatArray(taps.size) { (taps[it] / sum).toFloat() }
  }

  fun convert(input: ShortArray, count: Int, output: ByteBuffer) {
    output.clear()
    for (i in 0 until count) {
      history[next] = input[i]
      next = (next + 1) % history.size
      phase += 160
      if (phase < 441) continue
      phase -= 441
      val filter = filters[phase]
      var index = next
      var value = 0f
      for (weight in filter) {
        if (--index < 0) index = history.lastIndex
        value += history[index] * weight
      }
      output.putShort(value.roundToInt().coerceIn(-32768, 32767).toShort())
    }
  }
}
